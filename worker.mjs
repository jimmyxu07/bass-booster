import { handleSiteApi } from "./backend/site-api.mjs";

// CSP script-src (CSP_SCRIPT_SRC wrangler var):
//   unset / anything else -> no script-src of either kind (the default). The
//                            enforced header still carries base-uri,
//                            object-src, frame-src, frame-ancestors and
//                            form-action on every response.
//   "enforce"             -> script-src joins the enforced header, by an
//                            explicit per-site decision.
// The default used to be Content-Security-Policy-Report-Only with no report
// endpoint: it enforced nothing, reported nowhere, and every browser logged a
// console error about it on every page, which the QA tester reported as the
// site's defect (Mashup Creator run_0a7bd2d5-2e9-infra-qa, 2026-11-14).
// Enforcing by default is not safe yet: the sites' ad and analytics tags load
// scripts the allowlist cannot foresee, and a blocked script is a broken tool
// or lost revenue that nothing on the page reports.
// The enforce allowlist comes from dist/__shipsite/csp.json (written by the
// postbuild generate-csp-manifest.mjs): per-route sha256 hashes for inline
// scripts plus the sanctioned external script hosts, with 'wasm-unsafe-eval'
// and blob: for the in-browser tools (WebAssembly decoders, blob-URL workers
// and audio worklets). A missing manifest or an unmapped route fails open: no
// script-src is sent for that response, with a console note so the gap is
// observable.
const cspManifestCache = new WeakMap();

function loadCspManifest(env, requestUrl) {
  let cached = cspManifestCache.get(env.ASSETS);
  if (!cached) {
    cached = env.ASSETS.fetch(new URL("/__shipsite/csp.json", requestUrl))
      .then(async (response) => {
        if (!response.ok) throw new Error(`status_${response.status}`);
        const manifest = await response.json();
        if (!manifest || typeof manifest !== "object" || typeof manifest.routes !== "object" || manifest.routes === null) {
          throw new Error("malformed_manifest");
        }
        return manifest;
      })
      .catch((error) => {
        console.warn(`csp-manifest-unavailable: withholding script-src (fail-open): ${error?.message ?? error}`);
        return null;
      });
    cspManifestCache.set(env.ASSETS, cached);
  }
  return cached;
}

// Request pathname -> manifest route key. Must stay behavior-identical to
// routeKeyForDistPath in scripts/generate-csp-manifest.mjs.
export function cspRouteKey(pathname) {
  let path = pathname;
  if (path.endsWith("/index.html")) path = path.slice(0, -"/index.html".length);
  else if (path.endsWith(".html")) path = path.slice(0, -".html".length);
  while (path.length > 1 && path.endsWith("/")) path = path.slice(0, -1);
  return path === "" ? "/" : path;
}

// huggingface.co answers a model download whose Referer is a *.workers.dev
// page with a 404 and no CORS header, while the same request with no Referer,
// or with a custom-domain or pages.dev Referer, gets its CDN redirect and
// Access-Control-Allow-Origin (measured 2026-11-17). Under
// strict-origin-when-cross-origin every preview's on-device model failed to
// load and the tool fell back silently (Mashup Creator HTDemucs). A page on
// workers.dev (previews, dev Workers, a site with no domain yet) therefore
// sends no Referer off its own origin; a site on its own domain keeps the
// default policy, so ad networks, partners' referral reports and API keys
// restricted by referrer still see where the visitor came from. Must stay
// behavior-identical to referrerPolicyFor in worker.backend.mjs.
export function referrerPolicyFor(requestUrl) {
  let host = "";
  try { host = new URL(requestUrl).hostname.toLowerCase(); } catch { /* unparsable: strictest */ return "same-origin"; }
  return host === "workers.dev" || host.endsWith(".workers.dev") ? "same-origin" : "strict-origin-when-cross-origin";
}

// Search hygiene the asset layer leaves out (claude-seo audit of Beat Maker,
// 2026-11-18). Must stay behavior-identical to the same functions in
// worker.backend.mjs.
// - A visitor or crawler on plain http is sent to https once, permanently.
//   HSTS only works after a first https visit, and http answered 200, so
//   every page also existed at a second, insecure URL. Local hosts
//   (wrangler dev, the local stack) keep http.
export function httpsRedirectFor(requestUrl) {
  let url;
  try { url = new URL(requestUrl); } catch { return null; }
  if (url.protocol !== "http:") return null;
  const host = url.hostname.toLowerCase();
  if (host === "localhost" || host.endsWith(".localhost") || /^[\d.]+$/.test(host) || host.startsWith("[")) return null;
  url.protocol = "https:";
  return url.toString();
}

// - Once the custom domain is bound it is the site's only public address:
//   the deploy check refuses a workers.dev deployment URL that still serves
//   the site itself (Bass Booster run_3d07da8a-de9, 2026-11-29). The
//   canonical host comes from the platform-bound NEXT_PUBLIC_SITE_URL var;
//   with no var (local dev) nothing redirects. The canonical host itself,
//   local hosts (wrangler dev, the local stack) and every non-workers.dev
//   host are left alone; only a workers.dev host is moved, always to the
//   https canonical origin, so this runs before httpsRedirectFor and an
//   http workers.dev request reaches the domain in one hop. Production
//   only: the fetch handler gates this on SHIPSITE_ENVIRONMENT, because a
//   preview never leaves its own address.
export function canonicalRedirectFor(requestUrl, siteUrl) {
  if (!siteUrl || !String(siteUrl).trim()) return null;
  let canonical;
  try { canonical = new URL(siteUrl); } catch { return null; }
  if (canonical.protocol !== "https:") return null;
  let request;
  try { request = new URL(requestUrl); } catch { return null; }
  const canonicalHost = canonical.hostname.toLowerCase();
  const host = request.hostname.toLowerCase();
  if (host === canonicalHost) return null;
  if (host === "localhost" || host.endsWith(".localhost") || /^[\d.]+$/.test(host) || host.startsWith("[")) return null;
  if (host !== "workers.dev" && !host.endsWith(".workers.dev")) return null;
  return canonical.origin + request.pathname + request.search;
}

// - A page or crawler request is moved with 301. Any other method (a
//   webhook or form POST sent to http) gets 308, because a 301 lets the
//   client resend it as a GET without its body.
export function httpsRedirectStatus(method) {
  return method === "GET" || method === "HEAD" ? 301 : 308;
}

// - The asset layer's trailing-slash redirect (/pricing -> /pricing/) is a
//   307, which says "temporary"; the slash URL is the canonical one for
//   good, so the redirect says so (308 keeps the method like 307 does).
export function permanentRedirectStatus(status) {
  return status === 307 ? 308 : status;
}

// - Next's hashed build output (/_next/static/), and the platform files
//   emit-static-assets.mjs names by their hash (/__shipsite/static/), never
//   change under their name, yet they were served max-age=0, so every page
//   view re-checked every script and stylesheet. Hashed files are cached for
//   a year, on a 304 too, since a revalidation answer replaces the cached
//   headers.
export function cacheControlFor(pathname, status) {
  return (status === 200 || status === 304) && (pathname.startsWith("/_next/static/") || pathname.startsWith("/__shipsite/static/")) ? "public, max-age=31536000, immutable" : null;
}

// Request-time search indexing. Static HTML robots meta is decided at build
// by isPreviewDeployment in lib/site-config.ts: the contract domain
// (bassbooster.online) and a production site URL stay indexable even when
// NEXT_PUBLIC_BUILD_ENV is unset. This header is the other half — *.workers.dev
// and shipsite-preview hosts stay noindex, nofollow even if that export was
// built indexable. The production host never gets this header. Must stay
// behavior-identical to isPreviewHostname in lib/site-config.ts.
const CONTRACT_PRODUCTION_HOST = "bassbooster.online";

export function isPreviewHostname(hostname) {
  const host = String(hostname || "").trim().toLowerCase();
  if (!host) return false;
  if (host === "workers.dev" || host.endsWith(".workers.dev")) return true;
  if (host === "shipsite-preview.dev" || host.endsWith(".shipsite-preview.dev")) return true;
  return host.split(".").includes("shipsite-preview");
}

export function shouldNoindexResponse(requestUrl, env) {
  let host = "";
  try { host = new URL(requestUrl).hostname.toLowerCase(); } catch { /* fall through */ }
  if (host) {
    if (isPreviewHostname(host)) return true;
    if (host === CONTRACT_PRODUCTION_HOST || host === `www.${CONTRACT_PRODUCTION_HOST}`) return false;
    let configured = "";
    try { configured = new URL(env?.NEXT_PUBLIC_SITE_URL).hostname.toLowerCase(); } catch { configured = ""; }
    if (configured && !isPreviewHostname(configured) && (host === configured || host === `www.${configured}`)) return false;
  }
  return env?.SHIPSITE_ENVIRONMENT === "preview";
}

// - The twin host (www.example.com when the canonical host is example.com, or
//   the other way round) used to serve the site itself, so every page existed
//   at a second address and search engines had to pick one. The twin moves to
//   the canonical host with a 301, path and query preserved, for static
//   public pages only (simple page paths, robots.txt, sitemap.xml).
//   Production only — a preview never leaves its own address. GET/HEAD only.
//   Never for the worker's own /api routes (they are handled before this runs,
//   and the path guard refuses them anyway) nor for auth, payment, account or
//   webhook paths, and never for a URL carrying an OAuth or checkout code,
//   token, state or session id — those parameters must reach the host that
//   started the flow. Anything uncertain (a canonical URL that is not a clean
//   https origin without a path, a workers.dev / pages.dev / localhost
//   canonical host, a non-https or port-bearing request) is skipped, never
//   redirected.
export function publicHostRedirect(request, env) {
  if (env.SHIPSITE_ENVIRONMENT !== "production" || !["GET", "HEAD"].includes(request.method)) return null;
  const url = new URL(request.url);
  let site;
  try { site = new URL(env.NEXT_PUBLIC_SITE_URL); } catch { return null; }
  if (site.protocol !== "https:" || site.port || site.pathname !== "/" || url.port || url.protocol !== "https:" ||
      !site.hostname.includes(".") || /(?:^|\.)(?:workers\.dev|pages\.dev|localhost)$/.test(site.hostname)) return null;
  const twin = site.hostname.startsWith("www.") ? site.hostname.slice(4) : "www." + site.hostname;
  if (url.hostname !== twin || !/^\/(?:[a-z0-9-]+\/)*[a-z0-9-]*$|^\/(?:robots\.txt|sitemap\.xml)$/i.test(url.pathname) ||
      /\/(?:api|auth|oauth|callback|login|logout|sign-?in|sign-?up|account|billing|checkout|pay|payment|webhooks?|admin)(?:\/|$)/i.test(url.pathname) ||
      /(?:^|[?&])(?:code|token|state|session_id)=/i.test(url.search)) return null;
  url.hostname = site.hostname;
  return url.href;
}

// - A deploy replaces Next's hashed stylesheets with new hashes, and a visitor
//   still holding the old HTML then requests a stylesheet that no longer
//   exists: the page loads unstyled behind a 404 that looks like a serving bug
//   (the propagation-gap class of run_2873ca24-9c0-infra). The first 200
//   answer for a public hashed CSS file is therefore kept in the edge cache,
//   and a later production 404 for that exact URL is answered from it. The
//   cache is read only on a 404 — a live asset is never replaced by the cache
//   — entries are marked X-Shipsite-Style so nothing else lands there, and
//   every failure (no Cache API, a lost put race) leaves the original response
//   untouched, so cache availability never blocks asset delivery.
async function retainedStyle(request, response, env, ctx) {
  const url = new URL(request.url);
  if (env.SHIPSITE_ENVIRONMENT !== "production" || request.method !== "GET" || url.search ||
      request.headers.has("Authorization") || request.headers.has("Range") ||
      !/^\/(?:_next\/static\/(?:chunks|css)|__shipsite\/static)\/(?:recipe\.)?[a-z0-9_-]{8,}\.css$/i.test(url.pathname)) return response;
  try {
    const cache = globalThis.caches?.default;
    if (!cache) return response;
    if (response.status === 404) {
      const old = await cache.match(url.href);
      if (old?.status === 200 && old.headers.get("X-Shipsite-Style") === "1" && /^text\/css\b/i.test(old.headers.get("Content-Type"))) return old;
    }
    if (ctx?.waitUntil && response.status === 200 && /^text\/css\b/i.test(response.headers.get("Content-Type")) &&
        !response.headers.has("Set-Cookie") && !/private|no-store/i.test(response.headers.get("Cache-Control"))) {
      const copy = new Response(response.clone().body, { headers: {
        "Content-Type": "text/css; charset=utf-8", "Cache-Control": "public, max-age=2592000, immutable", "X-Shipsite-Style": "1",
      } });
      ctx.waitUntil(cache.put(url.href, copy).catch(() => {}));
    }
  } catch { /* Cache availability never blocks asset delivery. */ }
  return response;
}

export default {
  async fetch(request, env, ctx) {
    // A workers.dev host must not serve the site once the domain is bound:
    // this is evaluated before the http->https hop, so an http workers.dev
    // request lands on the https domain in one redirect (see
    // canonicalRedirectFor). Production only: a preview never leaves its own
    // address, so the preview and local dev skip this branch and fall
    // through to the handling below (its preview branch already adds the
    // noindex header).
    if (env.SHIPSITE_ENVIRONMENT === "production") {
      const canonicalUrl = canonicalRedirectFor(request.url, env.NEXT_PUBLIC_SITE_URL);
      if (canonicalUrl) {
        const redirectHeaders = { Location: canonicalUrl, "Cache-Control": "public, max-age=3600" };
        if (shouldNoindexResponse(request.url, env)) redirectHeaders["X-Robots-Tag"] = "noindex, nofollow";
        return new Response(null, { status: httpsRedirectStatus(request.method), headers: redirectHeaders });
      }
    }
    const secureUrl = httpsRedirectFor(request.url);
    if (secureUrl) {
      const redirectHeaders = { Location: secureUrl, "Cache-Control": "public, max-age=3600" };
      if (shouldNoindexResponse(request.url, env)) redirectHeaders["X-Robots-Tag"] = "noindex, nofollow";
      return new Response(null, { status: httpsRedirectStatus(request.method), headers: redirectHeaders });
    }
    // The site's own /api routes (events, contact form) are worker code, not
    // static assets. They go out with the same security headers a page gets.
    if (new URL(request.url).pathname.startsWith("/api/")) {
      const apiResponse = await handleSiteApi(request, env, ctx);
      const apiHeaders = new Headers(apiResponse.headers);
      apiHeaders.set("Strict-Transport-Security", "max-age=31536000; includeSubDomains; preload");
      apiHeaders.set("X-Content-Type-Options", "nosniff");
      if (shouldNoindexResponse(request.url, env)) apiHeaders.set("X-Robots-Tag", "noindex, nofollow");
      return new Response(apiResponse.body, { status: apiResponse.status, statusText: apiResponse.statusText, headers: apiHeaders });
    }

    // Twin-host redirect for static public pages only, after the custom
    // routes: /api (and auth, payment, webhook paths, which its own guard
    // also refuses) never bounce to the canonical host.
    if (env.SHIPSITE_ENVIRONMENT === "production") {
      const twinRedirect = publicHostRedirect(request, env);
      if (twinRedirect) {
        return new Response(null, { status: 301, headers: { Location: twinRedirect, "Cache-Control": "public, max-age=3600" } });
      }
    }

    const assetResponse = await env.ASSETS.fetch(request);
    // Awaited before any response header is applied: on a production 404 for
    // a hashed stylesheet this may swap in the cached original, which then
    // gets the same header treatment below (cache control, CSP, HSTS,
    // nosniff) a live asset gets.
    const response = await retainedStyle(request, assetResponse, env, ctx);
    const headers = new Headers(response.headers);
    const cacheControl = cacheControlFor(new URL(request.url).pathname, response.status);
    if (cacheControl) headers.set("Cache-Control", cacheControl);
    // The assets layer answers a miss (404) with no Content-Type header at
    // all. Paired with the nosniff header this worker always sets, firefox
    // reports any such script/style miss as `blocked due to MIME type ("")
    // mismatch` — which reads like a serving bug and buried a propagation
    // 404 behind a MIME mystery (run_2873ca24-9c0-infra, 2026-08-12). A body
    // without a declared type is served as plain text, so the block message
    // names an honest type and the 404 stays diagnosable as a 404.
    if (!headers.has("Content-Type")) headers.set("Content-Type", "text/plain; charset=utf-8");
    const preview = env.SHIPSITE_ENVIRONMENT === "preview";
    // workers.dev and shipsite-preview hosts stay out of search even when
    // SHIPSITE_ENVIRONMENT is not "preview". The production domain does not
    // get this header: page metadata emits index, follow for routes whose
    // index is true, including builds that omitted NEXT_PUBLIC_BUILD_ENV.
    if (shouldNoindexResponse(request.url, env)) headers.set("X-Robots-Tag", "noindex, nofollow");
    headers.set("Content-Security-Policy", `base-uri 'self'; object-src 'none'; frame-src 'self' https://www.youtube-nocookie.com; frame-ancestors ${preview ? "https://shipsite.ai https://www.shipsite.ai" : "'none'"}; form-action 'self' https://accounts.google.com https://connect.stripe.com`);
    headers.set("Strict-Transport-Security", "max-age=31536000; includeSubDomains; preload");
    headers.set("X-Content-Type-Options", "nosniff");
    if (!preview) headers.set("X-Frame-Options", "DENY");
    else headers.delete("X-Frame-Options");
    headers.set("Referrer-Policy", referrerPolicyFor(request.url));
    headers.set("Permissions-Policy", "camera=(), microphone=(self), geolocation=()");
    if (env.CF_VERSION_METADATA?.id) headers.set("X-Shipsite-Worker-Version", env.CF_VERSION_METADATA.id);
    const enforceScriptSrc = String(env.CSP_SCRIPT_SRC ?? "").toLowerCase() === "enforce";
    if (enforceScriptSrc && (headers.get("Content-Type") ?? "").toLowerCase().includes("text/html")) {
      const manifest = await loadCspManifest(env, request.url);
      // Unknown paths serve the exported 404 page, so its hashes are the
      // right ones for every 404 response regardless of the requested path.
      const routeKey = response.status === 404 ? "/404" : cspRouteKey(new URL(request.url).pathname);
      const hashes = manifest?.routes?.[routeKey];
      if (Array.isArray(hashes)) {
        const hosts = Array.isArray(manifest.hosts) ? manifest.hosts : [];
        const scriptSrc = ["script-src 'self' 'wasm-unsafe-eval' blob:", ...hosts, ...hashes.map((hash) => `'${hash}'`)].join(" ");
        headers.set("Content-Security-Policy", `${headers.get("Content-Security-Policy")}; ${scriptSrc}; worker-src 'self' blob:`);
      } else if (manifest) {
        console.warn(`csp-route-unmapped:${routeKey} — withholding script-src (fail-open)`);
      }
    }
    const status = permanentRedirectStatus(response.status);
    return new Response(response.body, { status, statusText: status === response.status ? response.statusText : "Permanent Redirect", headers });
  },

  // Domain mail: forward to the owner first, then keep a copy for the Studio inbox.
  async email(message, env, ctx) {
    let forwarded = true;
    try { await message.forward(env.SHIPSITE_MAIL_FORWARD_TO); } catch (error) { forwarded = false; console.warn("mail_forward_failed", String(error)); }
    let raw = "";
    try {
      const reader = message.raw.getReader();
      const parts = [];
      let size = 0;
      while (size < 65536) {
        const { done, value } = await reader.read();
        if (done) break;
        parts.push(value);
        size += value.byteLength;
      }
      reader.cancel().catch(() => {});
      const bytes = new Uint8Array(Math.min(size, 65536));
      let at = 0;
      for (const part of parts) {
        const take = part.subarray(0, bytes.length - at);
        bytes.set(take, at);
        at += take.length;
        if (at >= bytes.length) break;
      }
      raw = new TextDecoder().decode(bytes);
    } catch {}
    const attachments = [...raw.matchAll(/filename\*?=(?:"([^"]{1,200})"|([^;\r\n]{1,200}))/gi)].map((m) => (m[1] || m[2]).trim()).slice(0, 20);
    const keep = (async () => {
      await env.DB.prepare("CREATE TABLE IF NOT EXISTS shipsite_contact_messages (id TEXT PRIMARY KEY, path TEXT, payload TEXT, created_at TEXT)").run();
      await env.DB.prepare("INSERT INTO shipsite_contact_messages (id, path, payload, created_at) VALUES (?, ?, ?, ?)")
        .bind("msg_" + crypto.randomUUID().replace(/-/g, "").slice(0, 16), "mail:" + message.to,
          JSON.stringify({ channel: "email", from: message.from, to: message.to, forwarded, attachments, raw }), new Date().toISOString())
        .run();
    })();
    if (forwarded) { ctx.waitUntil(keep.catch((error) => console.warn("mail_copy_failed", String(error)))); return; }
    try { await keep; } catch (error) { console.warn("mail_copy_failed", String(error)); message.setReject("Temporary delivery failure, please try again later"); }
  },
};
