// The site's own API routes, served from worker.mjs (which imports
// handleSiteApi). Routes:
//   GET  /api/healthz                 → liveness
//   POST /api/_site/events            → telemetry event ingest
//   GET  /api/_site/events?name=…     → aggregate counts (the site's own social proof)
//   POST /api/contact                 → contact form → shipsite_contacts
//   GET  /api/pay/plan                → this caller's plan + every tier's limits (sell/limits)
//   GET  /api/pay/checkout?plan=&billing= → starts a checkout (browser: redirect chain; script: JSON)
//   GET  /api/pay/billing             → billing portal (paid tiers only)
//   POST /api/pay/webhook             → payment platform webhook: grants/updates the tier
//   GET  /api/auth/config             → {"sign_in_ready": bool} for the page's sign-in control
//   GET  /api/auth/google/start       → Google OAuth start (browser: redirect; script: JSON)
//   GET  /api/auth/google/callback    → OAuth callback → session cookie
//   GET  /api/auth/me                 → {"signed_in": …} for the page's own fetch
//   GET  /api/account                 → the signed-in visitor's account summary
//   POST /api/auth/signout            → clears the session
// Anything else answers a plain-language HTML page (never raw JSON to a
// browser navigation, never a 405 error page).
//
// Not-ready degradation is deliberate: while the owner has not added the
// payment keys or the Google client, a visitor link must never dead-end —
// the start routes 302 to a page of the site that says so, and script calls
// get a stable JSON error code.

const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS shipsite_events (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  props TEXT,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS shipsite_contact_messages (
  id TEXT PRIMARY KEY,
  path TEXT NOT NULL DEFAULT '/contact/',
  payload TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS shipsite_sessions (
  id TEXT PRIMARY KEY,
  token_hash TEXT NOT NULL,
  user_sub TEXT NOT NULL,
  user_email TEXT NOT NULL,
  expires_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS shipsite_sessions_token ON shipsite_sessions (token_hash);
CREATE TABLE IF NOT EXISTS shipsite_accounts (
  user_sub TEXT PRIMARY KEY,
  user_email TEXT NOT NULL,
  plan TEXT NOT NULL DEFAULT 'free',
  updated_at TEXT NOT NULL
);
`;

// The tiers the product sells. These numbers are the site's price source of
// truth for /api/pay/plan: they match content/pricing.json and the checkout
// products carry the same amounts. Paid tiers differ from free in batch,
// export formats, synced presets and bit depth — never in the free export
// itself (WAV stays free forever, no watermark, no wall).
const PROJECT_TAG = "shipsite_project_id";
const TIER_TAG = "shipsite_tier_id";

const PLANS = {
  free: {
    name: "Free",
    monthly: 0,
    yearly: 0,
    limits: {
      max_file_mb: 150,
      files_per_job: 1,
      export_formats: ["wav"],
      synced_presets: false,
      mp3_export: false,
      flac_export: false,
      bit_depth: 16,
    },
  },
  pro: {
    name: "Pro",
    monthly: 5,
    yearly: 39,
    limits: {
      max_file_mb: 150,
      files_per_job: "batch",
      export_formats: ["wav", "mp3_320"],
      synced_presets: true,
      mp3_export: true,
      flac_export: false,
      bit_depth: 16,
    },
  },
  studio: {
    name: "Studio",
    monthly: 12,
    yearly: 89,
    limits: {
      max_file_mb: 150,
      files_per_job: "batch",
      export_formats: ["wav", "mp3_320", "flac"],
      synced_presets: true,
      mp3_export: true,
      flac_export: true,
      bit_depth: 24,
    },
  },
};

const CHECKOUT_PLANS = ["pro", "studio"];
const BILLINGS = ["monthly", "yearly"];

const GOOGLE_AUTH_ENDPOINT = "https://accounts.google.com/o/oauth2/v2/auth";
const GOOGLE_TOKEN_ENDPOINT = "https://oauth2.googleapis.com/token";
const STRIPE_API = "https://api.stripe.com/v1";
const SESSION_COOKIE = "shipsite_session";
const STATE_COOKIE = "shipsite_oauth_state";
const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 30;

function escHtml(value) {
  return String(value).replace(/[&<>"']/g, (c) => (
    { "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" }[c]
  ));
}

// Human-readable HTML page for routes a browser may open (never raw JSON, never
// a raw error page). `body` is trusted HTML written by this module.
function htmlPage(url, title, body, status = 200) {
  return new Response(
    "<!doctype html>\n<html lang=\"en\">\n<head>\n<meta charset=\"utf-8\">\n" +
    "<meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">\n" +
    "<meta name=\"robots\" content=\"noindex\">\n<title>" + escHtml(title) + "</title>\n" +
    "<style>body{font-family:system-ui,sans-serif;max-width:36rem;margin:8vh auto;padding:0 1.25rem;line-height:1.5;color:#17181a}h1{font-size:1.35rem}a{color:#0b57d0}</style>\n" +
    "</head>\n<body>\n<h1>" + escHtml(title) + "</h1>\n" + body +
    "\n<p><a href=\"/\">Bass Booster home</a></p>\n</body>\n</html>",
    {
      status,
      headers: {
        "content-type": "text/html; charset=utf-8",
        "cache-control": "no-store",
        "x-robots-tag": "noindex, nofollow",
      },
    }
  );
}

export async function handleSiteApi(request, env, ctx) {
  const url = new URL(request.url);
  // The platform's contract addresses these routes as /api/_site/…; they are the
  // same handlers the site's own pages call under /api/….
  const route = url.pathname.replace(/^\/api\/_site\//, "/api/");

  try {
    await ensureSchema(ctx, env.DB, SCHEMA_SQL);
  } catch {
    // A schema hiccup must not take the routes down; each handler guards its
    // own store access.
  }

  // ---- plumbing -----------------------------------------------------------
  if (route === "/api/healthz") {
    return jsonResponse({ ok: true, environment: env.SHIPSITE_ENVIRONMENT ?? "preview" });
  }

  // ---- telemetry ----------------------------------------------------------
  if (route === "/api/events") {
    return handleEvents(request, env, ctx, url);
  }

  // ---- contact ------------------------------------------------------------
  if (route === "/api/contact") {
    return handleContact(request, env, ctx);
  }

  // ---- pay: plan ----------------------------------------------------------
  if (route === "/api/pay/plan") {
    return handlePayPlan(request, env, url);
  }

  // ---- pay: checkout ------------------------------------------------------
  if (route === "/api/pay/checkout") {
    return handlePayCheckout(request, env, url, ctx);
  }

  // ---- pay: billing portal ------------------------------------------------
  if (route === "/api/pay/billing") {
    return handlePayBilling(request, env, url);
  }

  // ---- pay: webhook -------------------------------------------------------
  if (route === "/api/pay/webhook") {
    return handlePayWebhook(request, env, ctx);
  }

  // ---- auth ---------------------------------------------------------------
  if (route === "/api/auth/config") {
    return jsonResponse({ sign_in_ready: googleReady(env) });
  }
  if (route === "/api/auth/google/start") {
    return handleGoogleStart(request, env, url);
  }
  if (route === "/api/auth/google/callback") {
    return handleGoogleCallback(request, env, url);
  }
  if (route === "/api/auth/me" || route === "/api/account") {
    return handleAccount(request, env, url);
  }
  if (route === "/api/auth/signout") {
    return handleSignout(request, env);
  }

  return humanFallback(url);
}

// ---------------------------------------------------------------------------
// Pay: plan — what this caller has, and every tier's limits.
// ---------------------------------------------------------------------------
async function handlePayPlan(request, env, url) {
  const sessionId = url.searchParams.get("session_id");
  if (sessionId) {
    // What a checkout session bought. Needs the payment keys; without them
    // this is a stable refusal, never a throw.
    if (!paymentsReady(env)) return jsonResponse({ error: "payments_not_configured" }, 503);
    const key = paymentKey(env);
    const res = await fetch(`${STRIPE_API}/checkout/sessions/${encodeURIComponent(sessionId)}`, {
      headers: { authorization: `Bearer ${key}` },
    });
    if (!res.ok) return jsonResponse({ error: "provider_error", status: res.status }, 502);
    const session = await res.json();
    const tier = session?.metadata?.[TIER_TAG] ?? null;
    return jsonResponse({
      status: session?.status ?? "unknown",
      paid: session?.payment_status === "paid" || session?.status === "complete",
      plan: PLANS[tier] ? tier : null,
      limits: PLANS[tier]?.limits ?? null,
    });
  }

  const session = await sessionFor(request, env);
  let tier = "free";
  if (session) tier = (await accountPlan(env, session.user_sub)) ?? "free";
  if (!PLANS[tier]) tier = "free";

  const plans = {};
  for (const [id, plan] of Object.entries(PLANS)) {
    plans[id] = { name: plan.name, monthly: plan.monthly, yearly: plan.yearly, limits: plan.limits };
  }

  return jsonResponse({
    paid: tier !== "free",
    plan: tier,
    limits: PLANS[tier].limits,
    used: {},
    plans,
    // The buy/sign-in controls only render as live links when the whole chain
    // can complete: sign-in first, then checkout.
    sign_in_ready: googleReady(env),
    checkout_ready: googleReady(env) && paymentsReady(env),
  });
}

// ---------------------------------------------------------------------------
// Pay: checkout — signed-out buys chain into sign-in (the platform contract);
// browsers always land on a page or the provider, scripts get JSON.
// ---------------------------------------------------------------------------
async function handlePayCheckout(request, env, url, ctx) {
  let body = null;
  if (request.method === "POST") {
    // The page links here with query params, so an empty body is fine; a
    // present-but-unparsable body is a validation refusal, not a crash.
    const raw = await request.text();
    if (raw.trim().length > 0) {
      try {
        body = JSON.parse(raw);
      } catch {
        return jsonResponse({ error: "invalid_body" }, 400);
      }
    }
  }
  const plan = url.searchParams.get("plan") ?? body?.plan ?? null;
  const billing = url.searchParams.get("billing") ?? body?.billing ?? "monthly";
  const nav = isNavigation(request);

  if (!CHECKOUT_PLANS.includes(plan) || !BILLINGS.includes(billing)) {
    if (nav) return redirectResponse(pricingUrl(url, "?checkout=invalid"), 303);
    return jsonResponse({ error: "invalid_plan", plan }, 422);
  }

  const checkoutUrl = `/api/pay/checkout?plan=${encodeURIComponent(plan)}&billing=${encodeURIComponent(billing)}`;

  // A signed-out visitor buys by signing in first; the checkout is where they
  // return. With no Google client the start route itself gives the honest
  // not-set-up answer — the site never routes around it with a signed-out checkout.
  const session = await sessionFor(request, env);
  if (!session) {
    if (nav) return redirectResponse(`/api/auth/google/start?return_to=${encodeURIComponent(checkoutUrl)}`, 302);
    return jsonResponse({ error: "sign_in_required" }, 409);
  }

  if (!paymentsReady(env)) {
    if (nav) return redirectResponse(pricingUrl(url, "?checkout=payments_not_configured"), 302);
    return jsonResponse({ error: "payments_not_configured" }, 503);
  }

  try {
    const successUrl = `${url.origin}/account/?checkout=complete`;
    const cancelUrl = `${url.origin}/pricing/?checkout=cancelled`;
    const checkout = await createStripeCheckout(env, {
      plan,
      billing,
      successUrl,
      cancelUrl,
      userSub: session.user_sub,
    });
    // The Worker writes checkout_started itself once the provider's checkout
    // exists — the analytics contract; deduped on the checkout session id.
    ctx?.waitUntil?.(storeWorkerEvent(env.DB, "checkout_started", { plan }, checkout.id));
    if (nav) return redirectResponse(checkout.url, 303);
    return jsonResponse({ url: checkout.url, id: checkout.id });
  } catch (err) {
    if (nav) return redirectResponse(pricingUrl(url, "?checkout=provider_error"), 302);
    return jsonResponse({ error: "provider_error", detail: String(err?.message ?? err).slice(0, 200) }, 502);
  }
}

// ---------------------------------------------------------------------------
// Pay: billing portal — a page address a signed-in paid visitor can open.
// ---------------------------------------------------------------------------
async function handlePayBilling(request, env, url) {
  const nav = isNavigation(request);
  const session = await sessionFor(request, env);
  if (!session) {
    if (nav) return redirectResponse("/signin/", 302);
    return jsonResponse({ error: "sign_in_required" }, 409);
  }
  const tier = (await accountPlan(env, session.user_sub)) ?? "free";
  if (!paymentsReady(env) || tier === "free") {
    if (nav) return redirectResponse("/account/?billing=not_configured", 302);
    return jsonResponse({ error: "payments_not_configured" }, 503);
  }
  try {
    const key = paymentKey(env);
    const res = await fetch(`${STRIPE_API}/billing_portal/sessions`, {
      method: "POST",
      headers: { authorization: `Bearer ${key}`, "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        customer: await stripeCustomerId(env, session.user_sub, key),
        return_url: `${url.origin}/account/`,
      }),
    });
    if (!res.ok) return jsonResponse({ error: "provider_error", status: res.status }, 502);
    const portal = await res.json();
    return redirectResponse(portal.url, 303);
  } catch {
    if (nav) return redirectResponse("/account/?billing=provider_error", 302);
    return jsonResponse({ error: "provider_error" }, 502);
  }
}

// ---------------------------------------------------------------------------
// Pay: webhook — the payment platform tells the site a tier was bought,
// changed or cancelled; the buyer's row in shipsite_accounts moves with it.
// ---------------------------------------------------------------------------
async function handlePayWebhook(request, env, ctx) {
  const secret = env.PAYMENT_WEBHOOK_SECRET ?? env.PAYMENT_TEST_WEBHOOK_SECRET ?? "";
  const raw = await request.text();
  const sig = request.headers.get("stripe-signature") ?? "";
  const parts = Object.fromEntries(sig.split(",").map((p) => p.split("=")));
  const expected = await hmacHex(secret, `${parts.t}.${raw}`);
  if (!secret || !parts.t || parts.v1 !== expected) {
    return jsonResponse({ error: "invalid_signature" }, 400);
  }
  let event;
  try {
    event = JSON.parse(raw);
  } catch {
    return jsonResponse({ error: "invalid_body" }, 400);
  }
  const type = event?.type ?? "";
  const obj = event?.data?.object ?? {};

  if (type === "checkout.session.completed" || type === "checkout.session.async_payment_succeeded") {
    const tier = obj?.metadata?.[TIER_TAG];
    const sub = obj?.client_reference_id ?? obj?.metadata?.user_sub;
    const email = obj?.customer_details?.email ?? obj?.customer_email ?? "";
    const amountUsd = typeof obj?.amount_total === "number" ? obj.amount_total / 100 : null;
    const test = isTestPayment(env);
    // The provider's own report, after the signature check above: written
    // once per checkout (the session id derives the evs_ id, so a replay is
    // a no-op), with the plan and amount the owner's revenue reads.
    ctx?.waitUntil?.(
      storeWorkerEvent(env.DB, "checkout_completed", { plan: PLANS[tier] ? tier : null, amount_usd: amountUsd, ...(test ? { test: true } : {}) }, obj?.id ?? null),
    );
    if (PLANS[tier] && sub) {
      await upsertAccount(env, sub, email, tier);
      // The grant itself is a purchase: the same facts, its own evs_ id.
      ctx?.waitUntil?.(
        storeWorkerEvent(env.DB, "purchase", { plan: tier, amount_usd: amountUsd, ...(test ? { test: true } : {}) }, obj?.id ?? null),
      );
    }
    return jsonResponse({ ok: true, handled: "checkout", tier: PLANS[tier] ? tier : null, amount_usd: amountUsd });
  }
  if (type === "customer.subscription.deleted" || type === "customer.subscription.paused") {
    const sub = obj?.metadata?.user_sub ?? obj?.client_reference_id;
    if (sub) await upsertAccount(env, sub, "", "free");
    return jsonResponse({ ok: true, handled: "subscription_ended" });
  }
  return jsonResponse({ ok: true, handled: false });
}

async function createStripeCheckout(env, { plan, billing, successUrl, cancelUrl, userSub }) {
  const key = paymentKey(env);
  const interval = billing === "yearly" ? "year" : "month";
  const project = env.SHIPSITE_PROJECT_ID ?? "";
  const clauses = [`active:'true'`, `metadata['${TIER_TAG}']:'${plan}'`];
  if (project) clauses.push(`metadata['${PROJECT_TAG}']:'${project}'`);
  const search = new URLSearchParams({ query: clauses.join(" AND "), limit: "20" });
  const priceRes = await fetch(`${STRIPE_API}/prices/search?${search}`, {
    headers: { authorization: `Bearer ${key}` },
  });
  if (!priceRes.ok) throw new Error(`price_search_${priceRes.status}`);
  const found = await priceRes.json();
  const price = (found.data ?? []).find((p) => p.recurring?.interval === interval);
  if (!price) throw new Error("price_not_found");

  const form = new URLSearchParams({
    mode: "subscription",
    "line_items[0][price]": price.id,
    "line_items[0][quantity]": "1",
    success_url: successUrl,
    cancel_url: cancelUrl,
    client_reference_id: userSub ?? "",
    "metadata[shipsite_project_id]": project,
    "metadata[shipsite_tier_id]": plan,
    "subscription_data[metadata][shipsite_project_id]": project,
    "subscription_data[metadata][shipsite_tier_id]": plan,
    "subscription_data[metadata][user_sub]": userSub ?? "",
  });
  const res = await fetch(`${STRIPE_API}/checkout/sessions`, {
    method: "POST",
    headers: { authorization: `Bearer ${key}`, "content-type": "application/x-www-form-urlencoded" },
    body: form,
  });
  if (!res.ok) throw new Error(`checkout_${res.status}`);
  const made = await res.json();
  return { url: made.url, id: made.id };
}

// ---------------------------------------------------------------------------
// Auth: Google OAuth
// ---------------------------------------------------------------------------
function googleReady(env) {
  return Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET);
}

function paymentsReady(env) {
  return Boolean((env.PAYMENT_PROVIDER ?? "") === "stripe" && paymentKey(env));
}

function paymentKey(env) {
  if ((env.SHIPSITE_ENVIRONMENT ?? "") === "preview" && env.PAYMENT_TEST_SECRET_KEY) {
    return env.PAYMENT_TEST_SECRET_KEY;
  }
  return env.PAYMENT_SECRET_KEY ?? env.PAYMENT_TEST_SECRET_KEY ?? "";
}

async function handleGoogleStart(request, env, url) {
  const returnTo = sanitizeReturnTo(url.searchParams.get("return_to") ?? "/account/");
  if (!googleReady(env)) {
    // Not configured: a browser press lands on the site's own sign-in page,
    // which says so in plain words; the page's own fetches keep JSON.
    if (isNavigation(request)) return redirectResponse("/signin/?sign_in=google_auth_not_configured", 302);
    return jsonResponse({ error: "google_auth_not_configured" }, 409);
  }
  const state = await signedState(env, returnTo);
  const redirectUri = new URL("/api/auth/google/callback", url.origin).toString();
  const authorize = new URL(GOOGLE_AUTH_ENDPOINT);
  authorize.searchParams.set("response_type", "code");
  authorize.searchParams.set("client_id", env.GOOGLE_CLIENT_ID);
  authorize.searchParams.set("redirect_uri", redirectUri);
  authorize.searchParams.set("scope", "openid email profile");
  authorize.searchParams.set("state", state);
  const headers = new Headers({ location: authorize.toString() });
  headers.append(
    "set-cookie",
    `${STATE_COOKIE}=${state}; HttpOnly; Secure; SameSite=Lax; Max-Age=600; Path=/`,
  );
  return new Response(null, { status: 302, headers });
}

async function handleGoogleCallback(request, env, url) {
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const cookieState = cookieValue(request, STATE_COOKIE);
  const back = "/signin/?sign_in=google_failed";
  if (!code || !state || state !== cookieState) return redirectResponse(back, 302);
  const payload = await verifyState(env, state);
  if (!payload) return redirectResponse(back, 302);

  const tokenRes = await fetch(GOOGLE_TOKEN_ENDPOINT, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: env.GOOGLE_CLIENT_ID,
      client_secret: env.GOOGLE_CLIENT_SECRET,
      redirect_uri: new URL("/api/auth/google/callback", url.origin).toString(),
      grant_type: "authorization_code",
    }),
  });
  if (!tokenRes.ok) return redirectResponse(back, 302);
  const tokens = await tokenRes.json();
  const claims = decodeJwtPayload(tokens?.id_token);
  if (!claims?.sub || !claims?.email) return redirectResponse(back, 302);

  await upsertAccount(env, claims.sub, claims.email, (await accountPlan(env, claims.sub)) ?? "free");
  const token = await createSession(env, claims.sub, claims.email);
  const headers = new Headers({
    location: new URL(payload.r ?? "/account/", url.origin).toString(),
  });
  headers.append(
    "set-cookie",
    `${SESSION_COOKIE}=${token}; HttpOnly; Secure; SameSite=Lax; Max-Age=${SESSION_TTL_MS / 1000}; Path=/`,
  );
  headers.append("set-cookie", `${STATE_COOKIE}=; HttpOnly; Secure; SameSite=Lax; Max-Age=0; Path=/`);
  return new Response(null, { status: 302, headers });
}

async function handleAccount(request, env, url) {
  const session = await sessionFor(request, env);
  if (!session) return jsonResponse({ signed_in: false, error: "sign_in_required" }, 401);
  const tier = (await accountPlan(env, session.user_sub)) ?? "free";
  const label = PLANS[tier]?.name ?? "Free";
  if (url.pathname === "/api/auth/me") {
    return jsonResponse({ signed_in: true, email: session.user_email, plan: tier });
  }
  return jsonResponse({
    email: session.user_email,
    plan: label,
    billing_ready: paymentsReady(env),
  });
}

async function handleSignout(request, env) {
  const session = await sessionFor(request, env);
  if (session) {
    try {
      await env.DB.prepare("DELETE FROM shipsite_sessions WHERE id = ?").bind(session.id).run();
    } catch {
      // best effort — the cookie is cleared regardless
    }
  }
  const headers = new Headers({ "content-type": "application/json; charset=utf-8" });
  headers.append("set-cookie", `${SESSION_COOKIE}=; HttpOnly; Secure; SameSite=Lax; Max-Age=0; Path=/`);
  return new Response(JSON.stringify({ ok: true }), { status: 200, headers });
}

// ---------------------------------------------------------------------------
// Sessions — the cookie holds the raw token, the database its SHA-256.
// ---------------------------------------------------------------------------
async function createSession(env, userSub, userEmail) {
  const raw = crypto.randomUUID().replace(/-/g, "") + crypto.randomUUID().replace(/-/g, "");
  const tokenHash = await sha256Hex(raw);
  const expires = new Date(Date.now() + SESSION_TTL_MS).toISOString();
  await env.DB.prepare(
    "INSERT INTO shipsite_sessions (id, token_hash, user_sub, user_email, expires_at) VALUES (?, ?, ?, ?, ?)",
  )
    .bind(crypto.randomUUID(), tokenHash, userSub, userEmail, expires)
    .run();
  return raw;
}

async function sessionFor(request, env) {
  const raw = cookieValue(request, SESSION_COOKIE);
  if (!raw) return null;
  try {
    const tokenHash = await sha256Hex(raw);
    const row = await env.DB.prepare(
      "SELECT id, user_sub, user_email, expires_at FROM shipsite_sessions WHERE token_hash = ?",
    )
      .bind(tokenHash)
      .first();
    if (!row) return null;
    if (new Date(row.expires_at).getTime() < Date.now()) return null;
    return row;
  } catch {
    return null;
  }
}

async function accountPlan(env, userSub) {
  try {
    const row = await env.DB.prepare("SELECT plan FROM shipsite_accounts WHERE user_sub = ?")
      .bind(userSub)
      .first();
    return row?.plan ?? null;
  } catch {
    return null;
  }
}

async function upsertAccount(env, userSub, userEmail, plan) {
  const now = new Date().toISOString();
  await env.DB.prepare(
    `INSERT INTO shipsite_accounts (user_sub, user_email, plan, updated_at)
     VALUES (?, ?, ?, ?)
     ON CONFLICT (user_sub) DO UPDATE SET plan = excluded.plan, user_email = excluded.user_email, updated_at = excluded.updated_at`,
  )
    .bind(userSub, userEmail || `${userSub}@unknown`, plan, now)
    .run();
}

async function stripeCustomerId(env, userSub, key) {
  const res = await fetch(`${STRIPE_API}/customers/search?query=metadata['user_sub']:'${encodeURIComponent(userSub)}'`, {
    headers: { authorization: `Bearer ${key}` },
  });
  const found = await res.json();
  const id = found?.data?.[0]?.id;
  if (!id) throw new Error("customer_not_found");
  return id;
}

// ---------------------------------------------------------------------------
// OAuth state — signed, short-lived, carries where the visitor returns to.
// ---------------------------------------------------------------------------
async function signedState(env, returnTo) {
  const payload = { r: returnTo, n: crypto.randomUUID(), t: Date.now() };
  const body = b64urlEncode(JSON.stringify(payload));
  const sig = await hmacHex(env.GOOGLE_CLIENT_SECRET, body);
  return `${body}.${sig}`;
}

async function verifyState(env, state) {
  const [body, sig] = String(state).split(".");
  if (!body || !sig) return null;
  const expected = await hmacHex(env.GOOGLE_CLIENT_SECRET, body);
  if (sig !== expected) return null;
  try {
    const payload = JSON.parse(b64urlDecode(body));
    if (!payload || typeof payload.t !== "number" || Date.now() - payload.t > 600_000) return null;
    return payload;
  } catch {
    return null;
  }
}

function decodeJwtPayload(token) {
  if (typeof token !== "string") return null;
  const part = token.split(".")[1];
  if (!part) return null;
  try {
    return JSON.parse(b64urlDecode(part));
  } catch {
    return null;
  }
}

function b64urlEncode(value) {
  return btoa(String.fromCharCode(...new TextEncoder().encode(value)))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

function b64urlDecode(value) {
  const pad = value.length % 4 ? "=".repeat(4 - (value.length % 4)) : "";
  return new TextDecoder().decode(
    Uint8Array.from(atob(value.replace(/-/g, "+").replace(/_/g, "/") + pad), (c) => c.charCodeAt(0)),
  );
}

function sanitizeReturnTo(value) {
  if (typeof value !== "string" || !value.startsWith("/") || value.startsWith("//")) return "/account/";
  return value;
}

// ---------------------------------------------------------------------------
// Plumbing kept from the earlier build: events, contact, fallback, helpers.
// ---------------------------------------------------------------------------
function cookieValue(request, name) {
  const header = request.headers.get("cookie") ?? "";
  for (const part of header.split(/;\s*/)) {
    const eq = part.indexOf("=");
    if (eq > -1 && part.slice(0, eq) === name) return part.slice(eq + 1);
  }
  return null;
}

function isNavigation(request) {
  const accept = request.headers.get("accept") ?? "";
  const mode = request.headers.get("sec-fetch-mode") ?? "";
  if (mode === "navigate") return true;
  if (mode === "cors" || mode === "same-origin") return false;
  return accept.includes("text/html");
}

function pricingUrl(url, query) {
  return new URL(`/pricing/${query}`, url.origin).toString();
}

function redirectResponse(location, status) {
  return new Response(null, { status, headers: { location } });
}

async function readJsonBody(request) {
  try {
    return await request.json();
  } catch {
    return undefined;
  }
}

async function hmacHex(secret, value) {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(value));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function sha256Hex(input) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(input));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function humanFallback(url, status = 404) {
  const title = "Nothing lives at this address";
  const body = `
    <p>This address is part of the app's plumbing and answers the site's own pages, not something to read.</p>
    <p><a href="/">Back to Bass Booster</a> — boost the bass of an MP3, WAV, FLAC or OGG right in your browser.</p>`;
  return htmlPage(url, title, body, status);
}

function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8" },
  });
}

async function ensureSchema(ctx, db, schemaSql) {
  if (!db) throw new Error("no DB binding");
  await db.exec(schemaSql);
}

async function handleEvents(request, env, ctx, url) {
  if (request.method === "POST") {
    let body;
    try {
      body = await request.json();
    } catch {
      return jsonResponse({ error: "invalid_body" }, 400);
    }
    const name = typeof body?.name === "string" ? body.name.slice(0, 80) : "";
    if (!name) return jsonResponse({ error: "invalid_body" }, 400);
    // purchase / refund / checkout_started / checkout_completed are the
    // Worker's own events — a payment only a provider webhook can report.
    // A browser POST of one of their names is refused and stores nothing.
    if (WORKER_ONLY_EVENTS.has(name)) return jsonResponse({ error: "reserved_event" }, 400);
    await ctx.waitUntil(storeEvent(env.DB, name, body.props ?? {}));
    return jsonResponse({ ok: true });
  }
  const name = url.searchParams.get("name") ?? "";
  try {
    const row = await env.DB.prepare("SELECT COUNT(*) AS n FROM shipsite_events WHERE name = ?")
      .bind(name)
      .first();
    return jsonResponse({ name, count: row?.n ?? 0 });
  } catch {
    return jsonResponse({ name, count: 0 });
  }
}

// The Worker's own events (analytics contract): purchase, refund,
// checkout_started, checkout_completed are never accepted from a browser
// POST — a payment the page reports itself is no payment. They are written
// here only, with an "evs_" id (16 lowercase hex) standing apart from the
// page's evt_ telemetry. A dedupe key (the checkout session id) derives the
// id, so a provider replay of the same checkout writes once: the second
// insert collides on the PRIMARY KEY and is a no-op.
const WORKER_ONLY_EVENTS = new Set(["purchase", "refund", "checkout_started", "checkout_completed"]);

async function storeWorkerEvent(db, name, props, dedupeKey) {
  try {
    let id;
    if (dedupeKey) {
      const digest = await sha256Hex(`evs:${name}:${dedupeKey}`);
      id = `evs_${digest.slice(0, 16)}`;
    } else {
      const bytes = crypto.getRandomValues(new Uint8Array(8));
      id = `evs_${[...bytes].map((b) => b.toString(16).padStart(2, "0")).join("")}`;
    }
    await db
      .prepare("INSERT INTO shipsite_events (id, name, props, created_at) VALUES (?, ?, ?, ?)")
      .bind(id, name, JSON.stringify(props ?? {}), new Date().toISOString())
      .run();
    return true;
  } catch {
    // Telemetry never breaks the visitor; a replayed checkout lands here too.
    return false;
  }
}

// A test-mode payment: the key in use is the test key, so the webhook's
// checkout_completed / purchase rows carry test: true and QA's test buys
// never mix into the owner's revenue.
function isTestPayment(env) {
  const key = paymentKey(env);
  return Boolean(key) && key === (env.PAYMENT_TEST_SECRET_KEY ?? "");
}

async function storeEvent(db, name, props) {
  try {
    await db
      .prepare("INSERT INTO shipsite_events (id, name, props, created_at) VALUES (?, ?, ?, ?)")
      .bind(crypto.randomUUID(), name, JSON.stringify(props ?? {}), new Date().toISOString())
      .run();
  } catch {
    // Telemetry never breaks the visitor.
  }
}

async function handleContact(request, env, ctx) {
  const url = new URL(request.url);
  if (request.method === "GET" || request.method === "HEAD") {
    // A browser opening this address gets a human page pointing at the form,
    // never raw JSON and never a raw error page.
    const body = `<p>This address is where the contact form delivers its messages. To write to the owner, use the <a href="/contact/">contact form</a> — it stores your message, and a person reads and answers it by email.</p>`;
    return htmlPage(url, "Contact Bass Booster", body);
  }
  if (request.method !== "POST") {
    return jsonResponse({ error: "method_not_allowed" }, 405);
  }
  let body;
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ error: "invalid_body" }, 400);
  }
  const name = typeof body?.name === "string" ? body.name.trim().slice(0, 120) : "";
  const email = typeof body?.email === "string" ? body.email.trim().slice(0, 200) : "";
  const message = typeof body?.message === "string" ? body.message.trim().slice(0, 4000) : "";
  // A validation refusal is a 400 JSON answer, never a throw; nothing is
  // stored until every required field checks out. The visitor's name is
  // optional — the form only asks for email and message.
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return jsonResponse({ error: "invalid_email" }, 400);
  }
  if (message.length < 2) {
    return jsonResponse({ error: "invalid_message" }, 400);
  }
  try {
    const id = crypto.randomUUID();
    // The messages table stores one JSON payload per message (name optional,
    // email + message required); `path` says which form sent it.
    const payload = JSON.stringify({ name, email, message });
    await env.DB.prepare(
      "INSERT INTO shipsite_contact_messages (id, path, payload, created_at) VALUES (?, ?, ?, ?)"
    )
      .bind(id, "/contact/", payload, new Date().toISOString())
      .run();
    return jsonResponse({ ok: true, id });
  } catch {
    return jsonResponse({ error: "storage_unavailable" }, 503);
  }
}
