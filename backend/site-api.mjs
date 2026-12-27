// The site's own /api routes, served from worker.mjs (imported there).
//   POST /api/_site/events  — the site's event stream (page_view, task_start,
//                             task_complete, export …)
//   POST /api/_site/contact — the contact form's messages
// Both store into the D1 database bound as DB in wrangler.toml. Preview and
// production each bind their own database, so QA's rows never reach the
// visitors' data. Anything else on /api answers a small human-readable page,
// not raw JSON: a visitor who opens one of these addresses in a browser gets
// words, and a probe that never existed gets a 405.

import { handlePay, planForRequest } from "./payments.mjs";
import { settleTrialTask } from "./trial-task.mjs";

const EVENT_NAME = /^[a-z][a-z0-9_]{1,39}$/;
const MAX_PROPS_BYTES = 2048;
const MAX_MESSAGE_CHARS = 10000;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const NINETY_DAYS_MS = 90 * 86400_000;

// Rate limiting is per visitor, in this isolate's memory: the QA visit header
// names the visit when present, otherwise the connecting IP. Buckets reset
// after their window; the map is pruned when it grows.
const rateBuckets = new Map();

function visitorKey(request) {
  return (
    request.headers.get("x-shipsite-qa-visit") ||
    request.headers.get("cf-connecting-ip") ||
    "unknown"
  );
}

function rateAllows(request, kind, max, windowMs) {
  const key = `${kind}:${visitorKey(request)}`;
  const now = Date.now();
  const bucket = rateBuckets.get(key);
  if (!bucket || now - bucket.start >= windowMs) {
    rateBuckets.set(key, { start: now, count: 1 });
    if (rateBuckets.size > 5000) {
      for (const [k, b] of rateBuckets) {
        if (now - b.start >= windowMs) rateBuckets.delete(k);
      }
    }
    return true;
  }
  bucket.count += 1;
  return bucket.count <= max;
}

function json(data, status) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}

function hexId(prefix) {
  const raw = new Uint8Array(8);
  crypto.getRandomValues(raw);
  return prefix + Array.from(raw, (b) => b.toString(16).padStart(2, "0")).join("");
}

async function readJson(request) {
  try {
    return { ok: true, body: await request.json() };
  } catch {
    return { ok: false, body: null };
  }
}

const str = (value) => (typeof value === "string" ? value.trim() : "");

// The tables are created by migrations/0001_init.sql in the real databases,
// but a fresh database (a new environment, the backend checker's local D1)
// has none yet. The API self-initializes with the same idempotent schema, so
// a write never fails with "no such table". Runs once per database per
// isolate; a failure lets the next request try again.
const SCHEMA_SQL = [
  `CREATE TABLE IF NOT EXISTS shipsite_events (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    path TEXT NOT NULL DEFAULT '/',
    props TEXT,
    occurred_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_shipsite_events_occurred_at
    ON shipsite_events (occurred_at)`,
  `CREATE TABLE IF NOT EXISTS shipsite_contact_messages (
    id TEXT PRIMARY KEY,
    path TEXT NOT NULL DEFAULT '/contact/',
    payload TEXT NOT NULL,
    created_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_shipsite_contact_messages_created_at
    ON shipsite_contact_messages (created_at)`,
  // Sign-in with the owner's own Google client: accounts and sessions live in
  // this site's D1 (migrations/0002_signin.sql in the real databases).
  `CREATE TABLE IF NOT EXISTS shipsite_accounts (
    id TEXT PRIMARY KEY,
    google_sub TEXT NOT NULL UNIQUE,
    email TEXT,
    name TEXT,
    created_at TEXT NOT NULL,
    last_seen_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS shipsite_sessions (
    id TEXT PRIMARY KEY,
    token_hash TEXT NOT NULL UNIQUE,
    user_sub TEXT NOT NULL,
    user_email TEXT,
    expires_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_shipsite_sessions_expires_at
    ON shipsite_sessions (expires_at)`,
];
const schemaReady = new Map();

function ensureSchema(env) {
  let ready = schemaReady.get(env.DB);
  if (!ready) {
    ready = (async () => {
      for (const statement of SCHEMA_SQL) {
        await env.DB.prepare(statement).run();
      }
    })();
    schemaReady.set(env.DB, ready);
    ready.catch(() => schemaReady.delete(env.DB));
  }
  return ready;
}

async function storeEvent(request, env, ctx) {
  if (!env.DB) return json({ error: "storage_unavailable" }, 503);
  await ensureSchema(env);
  if (!rateAllows(request, "events", 120, 60_000)) return json({ error: "rate_limited" }, 429);
  const parsed = await readJson(request);
  if (!parsed.ok || typeof parsed.body !== "object" || parsed.body === null || Array.isArray(parsed.body)) {
    return json({ error: "invalid_json" }, 400);
  }
  const body = parsed.body;
  const name = str(body.name);
  if (!EVENT_NAME.test(name)) return json({ error: "invalid_name" }, 400);
  const path = str(body.path).slice(0, 512) || "/";
  const propsObj =
    typeof body.props === "object" && body.props !== null && !Array.isArray(body.props) ? body.props : null;
  let propsJson = "{}";
  if (propsObj) {
    try {
      propsJson = JSON.stringify(propsObj);
    } catch {
      propsJson = "{}";
    }
  }
  if (propsJson.length > MAX_PROPS_BYTES) propsJson = "{}";
  // trial_task is the Worker's own settlement, written only server-side from
  // the job's existing completion reporting — never from a browser's word.
  if (name === "trial_task") return json({ error: "forbidden" }, 403);
  const id = hexId("evt_");
  const occurredAt = new Date().toISOString();
  await env.DB
    .prepare("INSERT INTO shipsite_events (id, name, path, props, occurred_at) VALUES (?, ?, ?, ?, ?)")
    .bind(id, name, path, propsJson, occurredAt)
    .run();
  // Rows older than 90 days are swept on each insert; the occurred_at index
  // keeps the delete cheap.
  ctx.waitUntil(
    env.DB
      .prepare("DELETE FROM shipsite_events WHERE occurred_at < ?")
      .bind(new Date(Date.now() - NINETY_DAYS_MS).toISOString())
      .run()
  );
  // The trial_task settlement row for this job is derived here, from what the
  // server itself can see (the reserved entitlement), not from props.
  ctx.waitUntil(settleTrialTask(env, request, name, propsObj, ctx));
  return json({ ok: true, id }, 201);
}

async function storeContact(request, env, ctx) {
  if (!env.DB) return json({ error: "storage_unavailable" }, 503);
  await ensureSchema(env);
  if (!rateAllows(request, "contact", 5, 3600_000)) return json({ error: "rate_limited" }, 429);
  const parsed = await readJson(request);
  if (!parsed.ok || typeof parsed.body !== "object" || parsed.body === null || Array.isArray(parsed.body)) {
    return json({ error: "invalid_json" }, 400);
  }
  const body = parsed.body;
  const email = str(body.email);
  if (!EMAIL_RE.test(email) || email.length > 254) return json({ error: "invalid_email" }, 400);
  const message = str(body.message);
  if (!message) return json({ error: "message_required" }, 400);
  if (message.length > MAX_MESSAGE_CHARS) return json({ error: "message_too_long" }, 400);
  const name = str(body.name).slice(0, 200);
  const payload = { email, message };
  if (name) payload.name = name;
  // Any other short field the form carries rides along in the payload.
  for (const [key, value] of Object.entries(body)) {
    if (key === "name" || key === "email" || key === "message" || key === "path" || key.startsWith("_")) continue;
    if (typeof value === "string" && value.length <= 500 && value.trim()) payload[key] = value.trim();
    else if (typeof value === "number" || typeof value === "boolean") payload[key] = value;
  }
  const path = str(body.path).slice(0, 512) || "/contact/";
  const id = hexId("msg_");
  const createdAt = new Date().toISOString();
  await env.DB
    .prepare("INSERT INTO shipsite_contact_messages (id, path, payload, created_at) VALUES (?, ?, ?, ?)")
    .bind(id, path, JSON.stringify(payload), createdAt)
    .run();
  return json({ ok: true, id }, 201);
}

function humanFallback() {
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Bass Booster</title><style>body{font-family:system-ui,sans-serif;background:#17140f;color:#f4eee1;display:grid;place-items:center;min-height:100vh;margin:0}main{max-width:32rem;padding:2rem;text-align:center}h1{font-size:1.4rem}a{color:#f4a83b}</style></head><body><main><h1>Nothing to read here</h1><p>This address is where the site&rsquo;s forms send their data. It answers POST requests from the site itself, not visits from a browser.</p><p><a href="/">Back to Bass Booster</a></p></main></body></html>`;
  return new Response(html, {
    status: 405,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      Allow: "POST",
    },
  });
}

// ---- Plans: the free / paid boundary --------------------------------------
// GET /api/pay/plan answers every caller the plan facts: whether this visitor
// holds a paid pass right now (read from the same grant the webhook and the
// checkout return write, with one bounded server-side refresh of a pending
// order when the webhook has not landed yet), their own limits, and every
// plan's limits so the pricing page and checkout quote the same numbers.
// Prices are not quoted here: the pricing page's own copy owns them.
const PLAN_LIMITS = {
  free: {
    max_file_mb: 100,
    max_duration_min: 90,
    batch_files: 1,
    processing: "in-browser",
    export_formats: ["wav"],
    preset_sync: false,
  },
  pro: {
    max_file_mb: 2048,
    max_duration_min: 180,
    batch_files: 10,
    processing: "cloud",
    cloud_render: "seconds",
    cloud_renders_per_month: 60,
    history_days: 30,
    export_formats: ["wav", "mp3"],
    preset_sync: false,
  },
  "pro-annual": {
    max_file_mb: 2048,
    max_duration_min: 180,
    batch_files: 10,
    processing: "cloud",
    cloud_render: "seconds",
    cloud_renders_per_month: 60,
    history_days: 30,
    export_formats: ["wav", "mp3"],
    preset_sync: false,
  },
};

async function planAnswer(env, request) {
  const pass = await planForRequest(env, request);
  return {
    paid: Boolean(pass),
    plan: pass ? pass.tier ?? null : null,
    limits: { ...PLAN_LIMITS[pass ? "pro" : "free"] },
    used: {},
    plans: {
      free: { id: "free", name: "Free", status: "available", limits: { ...PLAN_LIMITS.free } },
      // Pro and its annual twin are the paid launch's tiers: the entitlements
      // are quoted here so every page agrees on the numbers, but the status
      // stays coming_soon until the paid launch (no checkout anywhere yet).
      pro: { id: "pro", name: "Pro", status: "coming_soon", limits: { ...PLAN_LIMITS.pro } },
      "pro-annual": {
        id: "pro-annual",
        name: "Pro (annual)",
        status: "coming_soon",
        limits: { ...PLAN_LIMITS["pro-annual"] },
      },
    },
  };
}

// ---- Sign-in with the owner's own Google client ----------------------------
// GET /api/auth/config answers exactly {"sign_in_ready":true|false} and
// nothing else: true only when the Worker holds the owner's Google client id
// AND secret. While they are not saved, GET /api/auth/google/start keeps the
// not-ready answer (a script call gets 409
// {"error":"google_auth_not_configured"}, a browser navigation gets a 302 to a
// page of the site that says so — never a raw error page,
// run_5e0891aa-f74, 2026-12-01). Once the owner's client is saved, the same
// route sends the browser to accounts.google.com with this site's own
// client_id, scope "openid email profile", a random state and a random nonce,
// and Google returns to this site's own /api/auth/google/callback. The
// callback exchanges the code at Google's token endpoint, checks the returned
// id_token fully (RS256 signature against Google's public keys, issuer,
// audience, expiry, nonce), keeps the visitor's account and session in this
// site's D1 (never the platform's), and returns them to the site. The site
// launches free first, so no page carries a Sign in control yet: the flow is
// ready and turns on by itself when the owner's client arrives.
function signInReady(env) {
  return Boolean(
    String(env.GOOGLE_CLIENT_ID ?? "").trim() && String(env.GOOGLE_CLIENT_SECRET ?? "").trim(),
  );
}

const GOOGLE_AUTH_BASE = "https://accounts.google.com/o/oauth2/v2/auth";
const GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token";
// Google's OpenID discovery names the signing-keys host (jwks_uri); it is read
// from there at run time, never hard-coded.
const GOOGLE_DISCOVERY_URL = "https://accounts.google.com/.well-known/openid-configuration";
const SESSION_COOKIE = "shipsite_session";
const STATE_COOKIE = "shipsite_oauth_state";
const SESSION_DAYS = 30;

function browserNavigation(request) {
  return (request.headers.get("accept") ?? "").includes("text/html");
}

// A sign-in problem always lands the visitor back on the site with a reason
// in the query string, never on a raw error page (run_5e0891aa-f74).
function signInFailedRedirect(requestUrl, reason) {
  const back = new URL(`/?sign_in=${encodeURIComponent(reason)}`, requestUrl).toString();
  return new Response(null, {
    status: 302,
    headers: { Location: back, "Cache-Control": "no-store" },
  });
}

function googleNotReadyAnswer(request) {
  if (browserNavigation(request)) {
    return signInFailedRedirect(request.url, "google_auth_not_configured");
  }
  return json({ error: "google_auth_not_configured" }, 409);
}

function randomHex(bytes) {
  const raw = new Uint8Array(bytes);
  crypto.getRandomValues(raw);
  return Array.from(raw, (b) => b.toString(16).padStart(2, "0")).join("");
}

function cookieHeader(name, value, maxAgeSeconds) {
  const parts = [`${name}=${value}`, "Path=/", "HttpOnly", "Secure", "SameSite=Lax"];
  parts.push(maxAgeSeconds === 0 ? "Max-Age=0" : `Max-Age=${maxAgeSeconds}`);
  return parts.join("; ");
}

async function sha256Hex(text) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

// Google's public signing keys, cached in this isolate (they rotate rarely;
// an hour is well inside Google's cache window).
const jwksCache = { keys: null, fetchedAt: 0 };

async function googleSigningKeys() {
  if (jwksCache.keys && Date.now() - jwksCache.fetchedAt < 3600_000) return jwksCache.keys;
  const discovery = await fetch(GOOGLE_DISCOVERY_URL, { cf: { cacheTtl: 86400 } });
  if (!discovery.ok) throw new Error(`discovery_status_${discovery.status}`);
  const jwksUri = (await discovery.json())?.jwks_uri;
  if (typeof jwksUri !== "string" || !jwksUri.startsWith("https://")) {
    throw new Error("jwks_uri_missing");
  }
  const response = await fetch(jwksUri, { cf: { cacheTtl: 600 } });
  if (!response.ok) throw new Error(`jwks_status_${response.status}`);
  const jwks = await response.json();
  if (!Array.isArray(jwks?.keys) || jwks.keys.length === 0) throw new Error("jwks_malformed");
  jwksCache.keys = jwks.keys;
  jwksCache.fetchedAt = Date.now();
  return jwks.keys;
}

function b64urlToBytes(part) {
  const b64 = part.replace(/-/g, "+").replace(/_/g, "/");
  const padded = b64 + "=".repeat((4 - (b64.length % 4)) % 4);
  const binary = atob(padded);
  return Uint8Array.from(binary, (c) => c.charCodeAt(0));
}

// Full check of the id_token Google returned: RS256 signature against
// Google's published keys, issuer, audience (this site's own client_id),
// expiry and the nonce this Worker sent with the state.
async function verifyIdToken(idToken, clientId, expectedNonce) {
  const parts = String(idToken).split(".");
  if (parts.length !== 3) throw new Error("token_shape");
  const header = JSON.parse(new TextDecoder().decode(b64urlToBytes(parts[0])));
  const claims = JSON.parse(new TextDecoder().decode(b64urlToBytes(parts[1])));
  if (header.alg !== "RS256") throw new Error("token_alg");
  const keys = await googleSigningKeys();
  const jwk = keys.find((key) => key.kid === header.kid);
  if (!jwk) throw new Error("token_kid");
  const key = await crypto.subtle.importKey(
    "jwk",
    jwk,
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["verify"],
  );
  const ok = await crypto.subtle.verify(
    { name: "RSASSA-PKCS1-v1_5" },
    key,
    b64urlToBytes(parts[2]),
    new TextEncoder().encode(`${parts[0]}.${parts[1]}`),
  );
  if (!ok) throw new Error("token_signature");
  const issuers = ["accounts.google.com", "https://accounts.google.com"];
  if (!issuers.includes(claims.iss)) throw new Error("token_issuer");
  if (claims.aud !== clientId) throw new Error("token_audience");
  if (typeof claims.exp !== "number" || claims.exp * 1000 < Date.now() - 30_000) {
    throw new Error("token_expired");
  }
  if (!expectedNonce || claims.nonce !== expectedNonce) throw new Error("token_nonce");
  return claims;
}

async function googleStart(request, env) {
  if (!signInReady(env)) return googleNotReadyAnswer(request);
  if (!rateAllows(request, "auth", 30, 60_000)) {
    if (browserNavigation(request)) return signInFailedRedirect(request.url, "google_rate_limited");
    return json({ error: "rate_limited" }, 429);
  }
  const origin = new URL(request.url).origin;
  const state = randomHex(16);
  const nonce = randomHex(16);
  const authorizeUrl = new URL(GOOGLE_AUTH_BASE);
  authorizeUrl.searchParams.set("client_id", String(env.GOOGLE_CLIENT_ID).trim());
  authorizeUrl.searchParams.set("redirect_uri", `${origin}/api/auth/google/callback`);
  authorizeUrl.searchParams.set("response_type", "code");
  authorizeUrl.searchParams.set("scope", "openid email profile");
  authorizeUrl.searchParams.set("state", state);
  authorizeUrl.searchParams.set("nonce", nonce);
  return new Response(null, {
    status: 302,
    headers: {
      Location: authorizeUrl.toString(),
      "Cache-Control": "no-store",
      "Set-Cookie": cookieHeader(STATE_COOKIE, `${state}.${nonce}`, 600),
    },
  });
}

async function googleCallback(request, env, ctx) {
  const url = new URL(request.url);
  if (!signInReady(env)) {
    if (browserNavigation(request)) return signInFailedRedirect(request.url, "google_auth_not_configured");
    return json({ error: "google_auth_not_configured" }, 409);
  }
  if (!env.DB) return signInFailedRedirect(request.url, "google_storage_unavailable");
  const stateCookie = request.headers.get("cookie") ?? "";
  const stateMatch = stateCookie.match(new RegExp(`(?:^|;\\s*)${STATE_COOKIE}=([^;]+)`));
  const statePair = stateMatch ? stateMatch[1] : "";
  const [state, nonce] = statePair.split(".");
  const code = url.searchParams.get("code") ?? "";
  const returnedState = url.searchParams.get("state") ?? "";
  const clearStateCookie = cookieHeader(STATE_COOKIE, "", 0);
  if (!code || !state || !nonce || returnedState !== state) {
    const headers = { Location: signInFailedRedirect(request.url, "google_sign_in_failed").headers.get("Location"), "Cache-Control": "no-store", "Set-Cookie": clearStateCookie };
    return new Response(null, { status: 302, headers });
  }
  let claims;
  try {
    const tokenResponse = await fetch(GOOGLE_TOKEN_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: String(env.GOOGLE_CLIENT_ID).trim(),
        client_secret: String(env.GOOGLE_CLIENT_SECRET).trim(),
        redirect_uri: `${url.origin}/api/auth/google/callback`,
        grant_type: "authorization_code",
      }),
    });
    if (!tokenResponse.ok) throw new Error(`token_status_${tokenResponse.status}`);
    const tokens = await tokenResponse.json();
    if (!tokens?.id_token) throw new Error("token_missing");
    claims = await verifyIdToken(tokens.id_token, String(env.GOOGLE_CLIENT_ID).trim(), nonce);
  } catch {
    return new Response(null, {
      status: 302,
      headers: {
        Location: new URL("/?sign_in=google_sign_in_failed", request.url).toString(),
        "Cache-Control": "no-store",
        "Set-Cookie": clearStateCookie,
      },
    });
  }
  const now = new Date().toISOString();
  const sub = str(claims.sub).slice(0, 255);
  const email = str(claims.email).slice(0, 254);
  const name = str(claims.name).slice(0, 200);
  if (!sub) {
    return new Response(null, {
      status: 302,
      headers: {
        Location: new URL("/?sign_in=google_sign_in_failed", request.url).toString(),
        "Cache-Control": "no-store",
        "Set-Cookie": clearStateCookie,
      },
    });
  }
  await ensureSchema(env);
  await env.DB
    .prepare(
      `INSERT INTO shipsite_accounts (id, google_sub, email, name, created_at, last_seen_at)
       VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(google_sub) DO UPDATE SET
         email = excluded.email, name = excluded.name, last_seen_at = excluded.last_seen_at`,
    )
    .bind(hexId("acct_"), sub, email, name, now, now)
    .run();
  const token = randomHex(32);
  const tokenHash = await sha256Hex(token);
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 86400_000).toISOString();
  await env.DB
    .prepare(
      `INSERT INTO shipsite_sessions (id, token_hash, user_sub, user_email, expires_at)
       VALUES (?, ?, ?, ?, ?)`,
    )
    .bind(hexId("ses_"), tokenHash, sub, email, expiresAt)
    .run();
  // Expired sessions are swept on each sign-in; the expires_at index keeps
  // the delete cheap.
  ctx.waitUntil(
    env.DB.prepare("DELETE FROM shipsite_sessions WHERE expires_at < ?").bind(now).run(),
  );
  return new Response(null, {
    status: 302,
    headers: {
      Location: new URL("/", request.url).toString(),
      "Cache-Control": "no-store",
      "Set-Cookie": cookieHeader(SESSION_COOKIE, token, SESSION_DAYS * 86400),
    },
  });
}

// GET /api/auth/me: what the signed-in cookie says, for pages and scripts.
async function authMe(request, env) {
  const cookieHeader_ = request.headers.get("cookie") ?? "";
  const match = cookieHeader_.match(new RegExp(`(?:^|;\\s*)${SESSION_COOKIE}=([^;]+)`));
  if (!match) return json({ signed_in: false }, 200);
  if (!env.DB) return json({ signed_in: false }, 200);
  await ensureSchema(env);
  const tokenHash = await sha256Hex(match[1]);
  const row = await env.DB
    .prepare(
      "SELECT user_sub, user_email, expires_at FROM shipsite_sessions WHERE token_hash = ?",
    )
    .bind(tokenHash)
    .first();
  if (!row || row.expires_at <= new Date().toISOString()) {
    return json({ signed_in: false }, 200);
  }
  return json({ signed_in: true, sub: row.user_sub, email: row.user_email }, 200);
}

export async function handleSiteApi(request, env, ctx) {
  const pathname = new URL(request.url).pathname.replace(/\/+$/, "") || "/";
  if (request.method === "POST" && pathname === "/api/_site/events") {
    return storeEvent(request, env, ctx);
  }
  if (request.method === "POST" && pathname === "/api/_site/contact") {
    return storeContact(request, env, ctx);
  }
  if (pathname.startsWith("/api/pay/")) {
    const handled = await handlePay(request, env, ctx);
    if (handled) return handled;
  }
  if (request.method === "GET" && pathname === "/api/pay/plan") {
    return json(await planAnswer(env, request), 200);
  }
  if (request.method === "GET" && pathname === "/api/auth/config") {
    return json({ sign_in_ready: signInReady(env) }, 200);
  }
  if (request.method === "GET" && pathname === "/api/auth/google/start") {
    return googleStart(request, env);
  }
  if (request.method === "GET" && pathname === "/api/auth/google/callback") {
    return googleCallback(request, env, ctx);
  }
  if (request.method === "GET" && pathname === "/api/auth/me") {
    return authMe(request, env);
  }
  return humanFallback();
}
