// The site's own sales rail: one-time passes (Waffo checkout).
//   GET  /api/pay/status    — { ready, keysBound, mode, project, products }
//   GET  /api/pay/checkout?plan=pro[&from=/path] — persist order, open Waffo hosted checkout
//   GET  /api/pay/return    — bring the buyer back to where they pressed buy
//   POST /api/pay/webhook   — Waffo webhook: verify + atomic idempotent grant
//   POST /api/pay/restore   — a past buyer recovers their pass by receipt email
// Plans/pricing stay served by backend/site-api.mjs GET /api/pay/plan, which
// reads the grant this module writes.
import { WaffoPancake, verifyWebhook } from "@waffo/pancake-ts";
import { randomBytes, timingSafeEqual } from "node:crypto";

// The pass: what the site sells. One-time purchase, no renewal, so no billing
// portal and no cancel path — the pass steps (buy; "you have this pass") only.
export const PAY_TIERS = {
  pro: {
    tier: "pro",
    passId: "pro",
    title: "Pro Pass",
    kind: "onetime",
    priceCents: 900,
    currency: "USD",
    period: "onetime",
  },
};

const COOKIE = "bb_pass";
const COOKIE_DAYS = 365;

function siteOrigin(request) {
  return new URL(request.url).origin;
}

// A kept path: one leading "/", never "//" or "/\"; no backslash, whitespace,
// control character or %5C anywhere; parsed, it stays on this site's origin.
function keptPath(value, site) {
  if (typeof value !== "string" || value.length > 512) return null;
  if (!/^\/(?![\/\\])/.test(value) || /[\\\s\u0000-\u001f\u007f]|%5c/i.test(value) || /^\/%2f/i.test(value)) return null;
  let url;
  try {
    url = new URL(value, site);
  } catch {
    return null;
  }
  try {
    return url.origin === new URL(site).origin ? url.pathname + url.search : null;
  } catch {
    return null;
  }
}

// Which keys this environment charges with: the preview always takes the test
// keys, production always the live ones — never by whichever keys are present.
export function payEnv(env) {
  const isProduction = env.Ships === undefined && env.SHIPSITE_ENVIRONMENT === "production";
  if (isProduction) {
    return {
      mode: "live",
      environment: "prod",
      merchantId: env.PAYMENT_MERCHANT_ID,
      privateKey: env.PAYMENT_PRIVATE_KEY,
      keysBound: Boolean(env.PAYMENT_MERCHANT_ID && env.PAYMENT_PRIVATE_KEY),
    };
  }
  return {
    mode: "test",
    environment: "test",
    merchantId: env.PAYMENT_TEST_MERCHANT_ID,
    privateKey: env.PAYMENT_TEST_PRIVATE_KEY,
    keysBound: Boolean(env.PAYMENT_TEST_MERCHANT_ID && env.PAYMENT_TEST_PRIVATE_KEY),
  };
}

function clientFor(env) {
  const pay = payEnv(env);
  if (!pay.keysBound) return { pay, client: null };
  const client = new WaffoPancake({
    merchantId: pay.merchantId,
    privateKey: pay.privateKey,
    environment: pay.environment,
  });
  return { pay, client };
}

// The store's one-time products, listed over Waffo GraphQL. The SDK's product
// resource only creates, updates and publishes: `client.products` does not
// exist, so a catalog lookup must go through the query resource.
async function listStoreProducts(client, storeId) {
  const res = await client.graphql.query({
    query: `query($id: String!) { onetimeProducts(storeId: $id, limit: 50) { id name status metadata } }`,
    variables: { id: storeId },
  });
  const items = res?.data?.onetimeProducts;
  return Array.isArray(items) ? items : [];
}

function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...headers },
  });
}

function passCookie(token, request, maxAgeDays = COOKIE_DAYS) {
  const https = new URL(request.url).protocol === "https:";
  const parts = [
    `${COOKIE}=${token}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    `Max-Age=${maxAgeDays * 24 * 3600}`,
  ];
  if (https) parts.push("Secure");
  return parts.join("; ");
}

export function readPassCookie(request) {
  const cookie = request.headers.get("cookie") ?? "";
  const match = cookie.match(new RegExp(`(?:^|;\\s*)${COOKIE}=([A-Za-z0-9]+)`));
  return match ? match[1] : null;
}

export async function ensureOrdersTable(db) {
  await db.batch([
    db.prepare(
      `CREATE TABLE IF NOT EXISTS shipsite_orders (
        id TEXT PRIMARY KEY,
        provider TEXT NOT NULL DEFAULT 'waffo',
        store_id TEXT NOT NULL,
        mode TEXT NOT NULL,
        tier TEXT NOT NULL,
        period TEXT NOT NULL DEFAULT 'onetime',
        price_id TEXT,
        status TEXT NOT NULL DEFAULT 'pending',
        amount_cents INTEGER,
        currency TEXT,
        provider_order_id TEXT,
        provider_checkout_id TEXT,
        session_key TEXT,
        customer_email TEXT,
        from_path TEXT,
        granted_at TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      )`
    ),
    db.prepare(`CREATE INDEX IF NOT EXISTS idx_orders_provider_order ON shipsite_orders (provider_order_id)`),
    db.prepare(`CREATE INDEX IF NOT EXISTS idx_orders_session ON shipsite_orders (session_key)`),
    db.prepare(`CREATE INDEX IF NOT EXISTS idx_orders_email ON shipsite_orders (customer_email)`),
    db.prepare(`CREATE INDEX IF NOT EXISTS idx_orders_tier_status ON shipsite_orders (tier, status)`),
  ]);
  // The project the order was opened for, persisted before the redirect (an
  // ALTER on a table the batch just created in an older version; ignored when
  // the column is already there).
  try {
    await db.prepare(`ALTER TABLE shipsite_orders ADD COLUMN project_id TEXT`).run();
  } catch {
    // column exists
  }
  try {
    await db.prepare(`ALTER TABLE shipsite_orders ADD COLUMN from_path TEXT`).run();
  } catch {
    // column exists — but a table made by the 0003 migration lacks it, and
    // the checkout INSERT writes it: without this ALTER every checkout on
    // such a database dies into ?checkout=failed.
  }
}

// The buyer's grant, read from their cookie: what /api/pay/plan reports.
export async function passForRequest(env, request) {
  const token = readPassCookie(request);
  if (!token || !env.DB) return null;
  const row = await env.DB.prepare(
    `SELECT id, tier, status, granted_at, customer_email FROM shipsite_orders
     WHERE session_key = ? AND status = 'granted' LIMIT 1`
  )
    .bind(token)
    .first();
  if (!row) return null;
  // Conversion milestone: the first real read of a paid pass on this order.
  // Recorded once per order, server-side; never blocks the pass itself.
  try {
    const raw = new Uint8Array(8);
    crypto.getRandomValues(raw);
    await env.DB
      .prepare(
        `INSERT INTO shipsite_events (id, name, path, props, occurred_at)
         SELECT ?, 'used_after_pay', ?, ?, ?
         WHERE NOT EXISTS (
           SELECT 1 FROM shipsite_events
           WHERE name = 'used_after_pay' AND json_extract(props, '$.order_id') = ?
         )`,
      )
      .bind(
        "evt_" + Array.from(raw, (b) => b.toString(16).padStart(2, "0")).join(""),
        "/",
        JSON.stringify({ order_id: row.id, tier: row.tier }),
        new Date().toISOString(),
        row.id,
      )
      .run();
  } catch {
    // Analytics must never break a pass read.
  }
  return { tier: row.tier, passId: PAY_TIERS[row.tier]?.passId ?? row.tier, grantedAt: row.granted_at, email: row.customer_email };
}

export async function payStatus(env) {
  const { pay, client } = clientFor(env);
  const products = [];
  if (client) {
    for (const tier of Object.values(PAY_TIERS)) {
      let productId = null;
      try {
        const list = await listStoreProducts(client, env.WAFFO_STORE_ID);
        const found = (list?.items ?? list ?? []).find(
          (p) => productMeta(p)?.shipsite_tier_id === tier.tier || productMeta(p)?.shipsite_tier_id === tier.passId
        );
        productId = found?.id ?? null;
      } catch {
        productId = null;
      }
      products.push({ tier: tier.tier, passId: tier.passId, priceUsd: tier.priceCents / 100, productId });
    }
  }
  return {
    ready: pay.keysBound && Boolean(env.WAFFO_STORE_ID),
    keysBound: pay.keysBound,
    mode: pay.mode,
    project: env.SHIPSITE_PROJECT_ID ?? null,
    store: env.WAFFO_STORE_ID ?? null,
    products,
  };
}

// Waffo's GraphQL has been seen returning product.metadata as a JSON string
// rather than an object: the tier lookup misses and checkout reports
// product_missing. Normalize both shapes before reading a tier tag.
function productMeta(p) {
  if (!p?.metadata) return null;
  if (typeof p.metadata === "string") {
    try {
      return JSON.parse(p.metadata);
    } catch {
      return null;
    }
  }
  return p.metadata;
}

// GET /api/pay/portal — the pass holder's manage page: pass tier, status and
// the contact path to cancel or ask about a charge. A visitor without a
// granted pass cookie is redirected to pricing.
function esc(value) {
  return String(value).replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]
  );
}

async function payPortal(request, env, db) {
  const site = siteOrigin(request);
  const token = readPassCookie(request);
  let row = null;
  if (token) {
    row = await db
      .prepare(
        `SELECT id, tier, status, granted_at, customer_email, amount_cents, currency FROM shipsite_orders
         WHERE session_key = ? AND status = 'granted' ORDER BY granted_at DESC LIMIT 1`
      )
      .bind(token)
      .first();
  }
  if (!row) return Response.redirect(`${site}/pricing/`, 303);
  const title = PAY_TIERS[row.tier]?.title ?? "Pro Pass";
  const amount = row.amount_cents != null ? `$${(row.amount_cents / 100).toFixed(2)}` : "$9";
  const granted = row.granted_at ? esc(String(row.granted_at).slice(0, 10)) : "—";
  const email = row.customer_email ? esc(row.customer_email) : "—";
  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>Manage your ${esc(title)} – Bass Booster</title>
<style>
  body { margin: 0; background: #faf9f6; color: #1c1917; font-family: system-ui, -apple-system, "Segoe UI", sans-serif; }
  main { max-width: 560px; margin: 0 auto; padding: 48px 24px 64px; }
  h1 { font-size: 1.5rem; line-height: 1.25; margin: 0 0 8px; }
  p { line-height: 1.6; margin: 12px 0; }
  .card { background: #fff; border: 1px solid #e7e2d9; border-radius: 12px; padding: 8px 24px; margin: 24px 0; }
  .row { display: flex; justify-content: space-between; gap: 16px; padding: 12px 0; border-bottom: 1px solid #f0ece4; }
  .row:last-child { border-bottom: none; }
  .k { color: #78716c; }
  .v { font-weight: 600; text-align: right; }
  a { color: inherit; }
</style>
</head>
<body>
<main>
<h1>Manage your ${esc(title)}</h1>
<p>Your pass is active on this browser. Here is what it covers, and how to change it.</p>
<div class="card">
  <div class="row"><span class="k">Pass</span><span class="v">${esc(title)}</span></div>
  <div class="row"><span class="k">Price</span><span class="v">${esc(amount)} · one-time, no renewal</span></div>
  <div class="row"><span class="k">Status</span><span class="v">Active</span></div>
  <div class="row"><span class="k">Activated</span><span class="v">${granted}</span></div>
  <div class="row"><span class="k">Receipt sent to</span><span class="v">${email}</span></div>
</div>
<p>To cancel your pass, or to ask about a charge or a refund, write to
<a href="mailto:hello@bassbooster.online">hello@bassbooster.online</a> or use the
<a href="/contact/">contact form</a>. We review every request and reply within 2 business days.</p>
<p><a href="/pricing/">Back to pricing</a> · <a href="/">Back to the tool</a></p>
</main>
</body>
</html>`;
  return new Response(html, {
    headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" },
  });
}

// A bot probing the checkout address: a real browser navigation is a redirect,
// never a page to index.
function isCrawler(request) {
  const ua = (request.headers.get("user-agent") ?? "").toLowerCase();
  return /bot|crawl|spider|slurp|preview|monitor|headless|curl|wget|python-requests/.test(ua);
}

export async function handlePay(request, env, ctx) {
  const url = new URL(request.url);
  const site = url.origin;
  const db = env.DB;
  await ensureOrdersTable(db);
  const path = url.pathname.replace(/\/$/, "");

  if (request.method === "GET" && path === "/api/pay/status") {
    return json(await payStatus(env));
  }

  // The pass holder's manage page (tier, status, cancel contact path);
  // anyone else is sent back to pricing.
  if (request.method === "GET" && path === "/api/pay/portal") {
    return payPortal(request, env, db);
  }

  if (request.method === "GET" && path === "/api/pay/checkout") {
    if (isCrawler(request)) return Response.redirect(`${site}/pricing/?checkout=coming-soon`, 303);
    const tierId = (url.searchParams.get("plan") ?? "").trim();
    const tier = PAY_TIERS[tierId];
    const { pay, client } = clientFor(env);
    if (!tier || !client || !env.WAFFO_STORE_ID) {
      // Nothing to sell from here: no keys bound in this environment or no
      // pass to sell — sales are not open. The buyer goes back to pricing
      // as coming-soon, never a 404 or a raw error.
      return Response.redirect(`${site}/pricing/?checkout=coming-soon`, 303);
    }
    // The tier's product must exist in this store before any order is opened:
    // a missing product (product_missing) means sales are not open for this
    // tier yet, and the buyer is redirected, never shown an error.
    const productId = await productIdForTier(env, tier).catch(() => null);
    if (!productId) {
      return Response.redirect(`${site}/pricing/?checkout=coming-soon`, 303);
    }
    const back = keptPath(url.searchParams.get("from"), site);
    const order = {
      id: "ord_" + randomBytes(12).toString("hex"),
      token: randomBytes(24).toString("hex"),
    };
    const now = new Date().toISOString();
    // Persist the opaque order before the buyer leaves: project, store, mode,
    // tier, price, and the page to return them to. The order id is also the
    // merchant reference sent to Waffo (orderMerchantExternalId), so the
    // returned session joins back to exactly this row.
    try {
      await db
        .prepare(
          `INSERT INTO shipsite_orders
           (id, provider, store_id, project_id, mode, tier, period, status, amount_cents, currency, session_key, from_path, created_at, updated_at)
           VALUES (?, 'waffo', ?, ?, ?, ?, ?, 'pending', ?, ?, ?, ?, ?, ?, ?)`
        )
        .bind(
          order.id,
          env.WAFFO_STORE_ID,
          env.SHIPSITE_PROJECT_ID ?? null,
          pay.mode,
          tier.tier,
          tier.period,
          tier.priceCents,
          tier.currency,
          order.token,
          back ?? "/",
          now,
          now
        )
        .run();
    } catch {
      // The order could not be opened (database unavailable): send the buyer
      // back to pricing instead of failing their navigation with a raw error.
      return Response.redirect(`${site}/pricing/?checkout=failed`, 303);
    }
    let session;
    try {
      const referer = (() => {
        try {
          const r = new URL(request.headers.get("referer") ?? "");
          return r.origin === site ? r.pathname + r.search : null;
        } catch {
          return null;
        }
      })();
      const from = back ?? keptPath(referer, site) ?? "/";
      session = await client.checkout.createSession({
        productId,
        currency: tier.currency,
        // The merchant reference is what survives on Waffo's order, payment,
        // refund and webhook payloads even if checkout metadata does not —
        // every callback joins on it, never on the session id.
        orderMerchantExternalId: order.id,
        metadata: {
          order_id: order.id,
          shipsite_project_id: env.SHIPSITE_PROJECT_ID ?? "",
          shipsite_tier_id: tier.tier,
          store_id: env.WAFFO_STORE_ID,
          mode: pay.mode,
        },
        successUrl: `${site}/api/pay/return?order=${order.id}&checkout=success`,
      });
      await db
        .prepare(`UPDATE shipsite_orders SET provider_checkout_id = ?, from_path = ?, updated_at = ? WHERE id = ?`)
        .bind(session?.id ?? session?.sessionId ?? null, from, new Date().toISOString(), order.id)
        .run();
    } catch (err) {
      await db
        .prepare(`UPDATE shipsite_orders SET status = 'failed', updated_at = ? WHERE id = ?`)
        .bind(new Date().toISOString(), order.id)
        .run();
      return Response.redirect(`${site}/pricing/?checkout=failed`, 303);
    }
    const checkoutUrl = session?.checkoutUrl ?? session?.url ?? session?.checkout_url;
    if (!checkoutUrl) {
      return Response.redirect(`${site}/pricing/?checkout=failed`, 303);
    }
    // The provider session exists: the funnel's "created" step, recorded
    // here (server-side) so it is never conflated with a cta_click.
    ctx?.waitUntil?.(
      recordPayEvent(db, "checkout_created", {
        order_id: order.id,
        tier: tier.tier,
        mode: pay.mode,
        project: env.SHIPSITE_PROJECT_ID ?? null,
      })
    );
    return new Response(null, {
      status: 303,
      headers: { location: checkoutUrl, "set-cookie": passCookie(order.token, request) },
    });
  }

  if (request.method === "GET" && path === "/api/pay/return") {
    const orderId = (url.searchParams.get("order") ?? "").trim();
    const outcome = url.searchParams.get("checkout") ?? "success";
    if (!orderId) return Response.redirect(`${site}/pricing/?checkout=failed`, 303);
    const row = await db.prepare(`SELECT * FROM shipsite_orders WHERE id = ? LIMIT 1`).bind(orderId).first();
    const from = keptPath(row?.from_path, site) ?? "/pricing/";
    let q;
    if (!row || row.provider !== "waffo") {
      q = "mismatch";
    } else if (outcome !== "success") {
      q = outcome;
    } else if (row.status === "granted") {
      q = "success";
    } else if (row.status === "pending") {
      // A success URL alone proves nothing: verify the settled payment
      // server-side against Waffo with this environment's own credentials
      // before the kept page may say success. Unverifiable stays pending.
      const verdict = await verifyPendingOrder(env, db, row);
      q = verdict.granted ? "success" : verdict.mismatch ? "mismatch" : "pending";
    } else {
      // mismatch, failed, refunded — the row already says which.
      q = row.status === "mismatch" ? "mismatch" : "failed";
    }
    return Response.redirect(`${site}${from}${from.includes("?") ? "&" : "?"}checkout=${q}&order=${orderId}`, 303);
  }

  if (request.method === "POST" && path === "/api/pay/webhook") {
    return handleWebhook(request, env, ctx);
  }

  if (request.method === "POST" && path === "/api/pay/restore") {
    let body;
    try {
      body = await request.json();
    } catch {
      return json({ error: "bad_request" }, 400);
    }
    const email = String(body?.email ?? "").trim().toLowerCase();
    if (!email || email.length > 200) return json({ error: "bad_request" }, 400);
    const row = await db
      .prepare(
        `SELECT id, session_key, tier FROM shipsite_orders
         WHERE lower(customer_email) = ? AND status = 'granted'
         ORDER BY granted_at DESC LIMIT 1`
      )
      .bind(email)
      .first();
    if (!row) return json({ restored: false }, 200);
    return json(
      { restored: true, tier: row.tier },
      200,
      { "set-cookie": passCookie(row.session_key, request) }
    );
  }

  return null;
}

function productIdForTier(env, tier) {
  // The product id is resolved against the store's catalog, tagged with this
  // project's tier id; found once per process and cached.
  productIdForTier.cache ??= {};
  const key = `${env.WAFFO_STORE_ID}:${tier.tier}:${payModeTag(env)}`;
  if (!productIdForTier.cache[key]) {
    productIdForTier.cache[key] = (async () => {
      const { client } = clientFor(env);
      const items = await listStoreProducts(client, env.WAFFO_STORE_ID);
      const found = items.find(
        (p) => productMeta(p)?.shipsite_tier_id === tier.tier && (p?.status ?? "active") === "active"
      );
      if (!found) throw new Error(`product_missing:${tier.tier}`);
      return found.id;
    })().catch((err) => {
      // A failed lookup must not poison the cache: once the product is
      // published, the next checkout resolves it without a redeploy.
      delete productIdForTier.cache[key];
      throw err;
    });
  }
  return productIdForTier.cache[key];
}

function payModeTag(env) {
  return payEnv(env).mode;
}

// Conversion milestones land in the same shipsite_events stream the site's
// funnel reads: checkout_created once the provider session exists, paid once
// the grant flips. Both are written server-side only — never from a browser's
// word — and a failure to record never stands between a buyer and checkout.
const eventsSchemaReady = new Map();
async function ensureEventsTable(db) {
  let ready = eventsSchemaReady.get(db);
  if (!ready) {
    ready = db
      .prepare(
        `CREATE TABLE IF NOT EXISTS shipsite_events (
          id TEXT PRIMARY KEY,
          name TEXT NOT NULL,
          path TEXT NOT NULL DEFAULT '/',
          props TEXT,
          occurred_at TEXT NOT NULL
        )`,
      )
      .run();
    eventsSchemaReady.set(db, ready);
  }
  await ready;
}

async function recordPayEvent(db, name, props, path) {
  try {
    await ensureEventsTable(db);
    const raw = new Uint8Array(8);
    crypto.getRandomValues(raw);
    const id = "evt_" + Array.from(raw, (b) => b.toString(16).padStart(2, "0")).join("");
    await db
      .prepare("INSERT INTO shipsite_events (id, name, path, props, occurred_at) VALUES (?, ?, ?, ?, ?)")
      .bind(id, name, path || "/pricing/", JSON.stringify(props ?? {}), new Date().toISOString())
      .run();
  } catch {
    // Analytics must never break a payment.
  }
}

// Waffo signs its webhooks with its own public key — verifyWebhook checks the
// signature; we check project, store, mode, order and amount before granting.
// Waffo's real envelope is { eventType, storeId, mode, data }: order.* events
// carry the order (with orderMetadata and the merchant reference) in `data`;
// checkout.* carry only { sessionId, status, orderId }, no amount, so they can
// never grant on their own — they are acknowledged without side effects.
async function handleWebhook(request, env, ctx) {
  const raw = await request.text();
  let event;
  try {
    event = verifyWebhook(raw, Object.fromEntries(request.headers));
  } catch {
    return json({ error: "bad_signature" }, 400);
  }
  const db = env.DB;
  const type = String(event?.eventType ?? event?.type ?? "");
  const data = event?.data ?? {};
  const order = data?.order ?? data;
  const metadata = order?.orderMetadata ?? order?.metadata ?? {};
  // The join key is the merchant reference we wrote before the redirect. A
  // session id is not an order id; a missing reference is acknowledged and
  // never joined by "the last pending row".
  const reference = String(data?.orderMerchantExternalId ?? metadata?.order_id ?? "").trim();
  if (!reference) return json({ received: true, matched: false });
  const row = await db.prepare(`SELECT * FROM shipsite_orders WHERE id = ? LIMIT 1`).bind(reference).first();
  if (!row || row.provider !== "waffo") return json({ received: true, matched: false });
  const eventStore = String(event?.storeId ?? order?.storeId ?? "");
  if (eventStore && eventStore !== row.store_id) return json({ received: true, matched: false });

  const refunded = type === "order.refunded" || type === "refund.completed";
  if (refunded) {
    await db
      .prepare(`UPDATE shipsite_orders SET status = 'refunded', updated_at = ? WHERE id = ? AND status = 'granted'`)
      .bind(new Date().toISOString(), row.id)
      .run();
    return json({ received: true, refunded: true });
  }
  const paid =
    ["order.completed", "order.paid"].includes(type) ||
    ["paid", "completed", "succeeded", "complete"].includes(
      String(order?.status ?? data?.status ?? "").toLowerCase(),
    );
  if (!paid) return json({ received: true, matched: true });

  const providerOrderId = String(order?.id ?? order?.orderId ?? data?.orderId ?? "");
  const amountKnown =
    Number.isFinite(Number(order?.amount ?? order?.totalAmount ?? NaN)) ||
    Number.isFinite(Number(order?.amountCents ?? order?.totalAmountCents ?? NaN));
  if (!amountKnown) {
    // This event carries no amount to check: verify the whole order
    // server-side with our credentials instead of trusting the event's word
    // for it — same lookup the checkout return uses.
    const verdict = await verifyPendingOrder(env, db, row);
    return json({ received: true, granted: verdict.granted, reason: verdict.reason ?? undefined });
  }
  const outcome = await grantOrderIfVerified(env, db, row, {
    order: order,
    metadata,
    providerOrderId,
  });
  return json({ received: true, granted: outcome.granted, reason: outcome.reason ?? undefined });
}

// The single grant both the webhook and the return verification go through:
// every binding must hold before an order flips from pending to granted, and
// the flip itself is atomic and idempotent — only a pending row updates, so a
// duplicate callback or a retried delivery grants exactly once.
async function grantOrderIfVerified(env, db, row, { order, metadata, providerOrderId }) {
  const tier = PAY_TIERS[row.tier];
  const amount = Number(order?.amount ?? order?.totalAmount ?? NaN);
  const amountCents = Number(order?.amountCents ?? order?.totalAmountCents ?? NaN);
  const amountOk =
    amount === row.amount_cents / 100 || amountCents === row.amount_cents;
  // Absent metadata proves nothing (Waffo may drop it past the checkout);
  // metadata that conflicts with the row we joined by reference is a mismatch.
  const projectOk =
    !env.SHIPSITE_PROJECT_ID ||
    metadata?.shipsite_project_id === undefined ||
    String(metadata.shipsite_project_id) === env.SHIPSITE_PROJECT_ID;
  const storeOk = String(metadata?.store_id ?? row.store_id) === row.store_id;
  const modeOk = String(metadata?.mode ?? row.mode) === row.mode;
  if (!tier || !projectOk || !storeOk || !modeOk || !amountOk) {
    await db
      .prepare(`UPDATE shipsite_orders SET status = 'mismatch', updated_at = ? WHERE id = ? AND status = 'pending'`)
      .bind(new Date().toISOString(), row.id)
      .run();
    return { granted: false, reason: "binding_mismatch" };
  }
  const email = String(order?.buyerEmail ?? order?.customerEmail ?? order?.email ?? "").trim().toLowerCase();
  const now = new Date().toISOString();
  const result = await db
    .prepare(
      `UPDATE shipsite_orders
       SET status = 'granted', provider_order_id = COALESCE(NULLIF(?, ''), provider_order_id), customer_email = COALESCE(NULLIF(?, ''), customer_email), granted_at = COALESCE(granted_at, ?), updated_at = ?
       WHERE id = ? AND status = 'pending'`
    )
    .bind(providerOrderId, email, now, now, row.id)
    .run();
  const granted = (result?.meta?.changes ?? 0) > 0;
  if (granted) {
    // Conversion milestone: the payment actually settled and the pass flipped.
    // Server-side only, from the verified grant — never a browser's word.
    await recordPayEvent(db, "paid", {
      order_id: row.id,
      tier: row.tier,
      mode: row.mode,
      amount_usd: row.amount_cents / 100,
      provider: row.provider ?? "waffo",
      provider_order_id: providerOrderId || null,
    }, row.from_path || undefined);
  }
  return { granted };
}

// Server-side verification of a pending order — used by the checkout return
// and the bounded plan refresh. Neither may trust the success URL: the
// settled payment is retrieved by the merchant reference we wrote before the
// redirect (never "the last pending row"; a session id is not an order id),
// the original order is retrieved with this environment's own credentials,
// and every binding — store, project, product, mode, currency, and the amount
// on both the order and the payment, discounts included — must hold before
// the row grants through the same atomic idempotent path the webhook uses.
// A payment that has not settled yet leaves the row pending; a binding that
// conflicts marks it mismatch.
const VERIFY_TTL_MS = 24 * 3600 * 1000;
const SETTLED_STATUSES = ["succeeded", "paid", "completed", "complete"];
export async function verifyPendingOrder(env, db, row) {
  const fail = (reason) => ({ verified: false, granted: false, reason });
  if (!row || row.provider !== "waffo") return fail("not_waffo");
  if (row.status !== "pending") return fail(`status_${row.status}`);
  const created = Date.parse(row.created_at ?? "");
  if (!Number.isFinite(created) || Date.now() - created > VERIFY_TTL_MS) return fail("expired");
  const { client } = clientFor(env);
  if (!client || !env.WAFFO_STORE_ID || row.store_id !== env.WAFFO_STORE_ID) return fail("not_ready");
  if (env.SHIPSITE_PROJECT_ID && row.project_id !== env.SHIPSITE_PROJECT_ID) return fail("project_mismatch");
  if (!PAY_TIERS[row.tier]) return fail("tier_unknown");

  // 1. The settled payment, joined by this order's own merchant reference.
  let payment = null;
  try {
    const res = await client.graphql.query({
      query: `query ($ref: String!) {
        payments(filter: { orderMerchantExternalId: { eq: $ref } }) {
          id orderId status orderMerchantExternalId
          snapshotAmountDetails { currency subtotal taxAmount total }
        }
      }`,
      variables: { ref: row.id },
    });
    const payments = res?.data?.payments ?? res?.payments ?? [];
    payment = payments.find((p) => p?.orderMerchantExternalId === row.id) ?? null;
  } catch {
    return fail("lookup_failed");
  }
  if (!payment) return fail("no_payment");
  if (!SETTLED_STATUSES.includes(String(payment.status ?? "").toLowerCase())) {
    return fail(`payment_${String(payment.status ?? "unknown").toLowerCase()}`);
  }
  const providerOrderId = String(payment.orderId ?? payment.onetimeOrder?.id ?? "");
  if (!providerOrderId) return fail("no_order");

  // 2. The original checkout's own order, retrieved with the same credentials.
  let order = null;
  try {
    const res = await client.graphql.query({
      query: `query ($id: String!) {
        onetimeOrder(id: $id) {
          id buyerEmail currency status testMode
          priceSnapshot { currency subtotal taxAmount total }
          onetimeProduct { id }
          payments { id status snapshotAmountDetails { currency subtotal taxAmount total } }
        }
      }`,
      variables: { id: providerOrderId },
    });
    order = res?.data?.onetimeOrder ?? res?.onetimeOrder ?? null;
  } catch {
    return fail("lookup_failed");
  }
  if (!order) return fail("order_missing");

  // 3. Every binding, from the provider's own data.
  let expectedProduct = null;
  try {
    expectedProduct = await productIdForTier(env, PAY_TIERS[row.tier]);
  } catch {
    expectedProduct = null;
  }
  const orderCents = Math.round(Number(order.priceSnapshot?.total) * 100);
  const payCents = Math.round(Number(payment.snapshotAmountDetails?.total) * 100);
  const settled = (order.payments ?? []).find(
    (p) =>
      p?.id === payment.id &&
      SETTLED_STATUSES.includes(String(p?.status ?? "").toLowerCase()),
  );
  const checks = [
    [Boolean(expectedProduct) && order.onetimeProduct?.id === expectedProduct, "product_mismatch"],
    [order.testMode === (row.mode === "test"), "mode_mismatch"],
    [
      String(order.currency ?? "").toUpperCase() === String(row.currency ?? "USD").toUpperCase(),
      "currency_mismatch",
    ],
    [orderCents === row.amount_cents, "amount_mismatch"],
    [payCents === row.amount_cents, "amount_mismatch"],
    [Boolean(settled), "payment_missing"],
  ];
  const bad = checks.find(([ok]) => !ok);
  if (bad) {
    await db
      .prepare(`UPDATE shipsite_orders SET status = 'mismatch', updated_at = ? WHERE id = ? AND status = 'pending'`)
      .bind(new Date().toISOString(), row.id)
      .run();
    return { verified: false, granted: false, reason: bad[1], mismatch: true };
  }

  // 4. Grant through the shared atomic idempotent path, with the bindings the
  //    provider itself returned (the row was joined by its own reference).
  const outcome = await grantOrderIfVerified(env, db, row, {
    order: { status: order.status, buyerEmail: order.buyerEmail, amount: orderCents / 100, amountCents: orderCents },
    metadata: {
      order_id: row.id,
      shipsite_project_id: env.SHIPSITE_PROJECT_ID ?? "",
      shipsite_tier_id: row.tier,
      store_id: row.store_id,
      mode: row.mode,
    },
    providerOrderId: order.id,
  });
  return { verified: true, granted: outcome.granted, reason: outcome.reason ?? undefined };
}

// What the page and the pricing rails read: the buyer's own grant, plus one
// bounded server-side refresh — if this session's newest pending Waffo order
// verifies against the provider right now (the webhook may not have landed
// yet), it grants now; anything unverifiable, refunded or mismatched stays
// ungranted and re-reads as free.
export async function planForRequest(env, request) {
  const direct = await passForRequest(env, request);
  if (direct || !env.DB) return direct;
  const token = readPassCookie(request);
  if (!token) return null;
  const row = await env.DB
    .prepare(
      `SELECT * FROM shipsite_orders WHERE session_key = ? AND provider = 'waffo' AND status = 'pending'
       ORDER BY created_at DESC LIMIT 1`,
    )
    .bind(token)
    .first();
  if (!row) return null;
  await verifyPendingOrder(env, env.DB, row);
  return passForRequest(env, request);
}

export function constantTimeEqual(a, b) {
  const ba = Buffer.from(String(a));
  const bb = Buffer.from(String(b));
  return ba.length === bb.length && timingSafeEqual(ba, bb);
}
