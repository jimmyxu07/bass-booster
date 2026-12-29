// The site's own sales rail: Pro subscriptions (Waffo checkout).
//   GET  /api/pay/status    — { ready, keysBound, mode, project, products, salesOpen }
//   GET  /api/pay/checkout?plan=pro|pro-annual[&from=/path] — persist order, open Waffo hosted checkout
//   GET  /api/pay/return    — bring the buyer back to where they pressed buy
//   POST /api/pay/webhook   — Waffo webhook: verify + atomic idempotent grant
//   POST /api/pay/restore   — a past buyer recovers their plan by receipt email
// Plans/pricing stay served by backend/site-api.mjs GET /api/pay/plan, which
// reads the grant this module writes.
import { WaffoPancake, verifyWebhook } from "@waffo/pancake-ts";
import { randomBytes, timingSafeEqual } from "node:crypto";

// What the site sells (Monetization Contract monetization/1.3): one paid tier,
// Pro, on monthly and annual billing — cloud render lane, batch of 10, files to
// 2 GB, 60 cloud renders a month, 30-day render history. Monthly $5, annual
// $50. No one-time pass, no second paid tier.
export const PAY_TIERS = {
  pro: {
    tier: "pro",
    passId: "pro",
    title: "Pro",
    kind: "subscription",
    priceCents: 500,
    currency: "USD",
    period: "month",
    annualOf: null,
  },
  "pro-annual": {
    tier: "pro-annual",
    passId: "pro",
    title: "Pro",
    kind: "subscription",
    priceCents: 5000,
    currency: "USD",
    period: "year",
    annualOf: "pro",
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

// The store's subscription products, listed over Waffo GraphQL (the SDK's
// product resource only creates, updates and publishes, so a catalog lookup
// goes through the query resource). Waffo's subscription products expose no
// queryable metadata, so tier matching joins on billing period + USD price —
// never on metadata that may not survive.
function waffoBillingPeriod(period) {
  return period === "year" ? "yearly" : "monthly";
}

function matchesTierProduct(product, tier) {
  if (String(product?.billingPeriod ?? "").toLowerCase() !== waffoBillingPeriod(tier.period)) return false;
  const usd = Array.isArray(product?.prices)
    ? product.prices.find((p) => String(p?.currency ?? "").toUpperCase() === "USD")
    : product?.prices?.USD;
  const amount = Number(usd?.priceInfo?.amount ?? usd?.amount ?? NaN);
  return Number.isFinite(amount) && Math.round(amount * 100) === tier.priceCents;
}

async function listStoreProducts(client, storeId) {
  const res = await client.graphql.query({
    query: `query($id: String!) { subscriptionProducts(storeId: $id) { id name billingPeriod status prices { currency priceInfo { amount } } } }`,
    variables: { id: storeId },
  });
  const items = res?.data?.subscriptionProducts;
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
        // Same resolution checkout charges with: an explicit WAFFO_PRODUCT_<TIER>
        // var wins, otherwise the store catalog lookup.
        productId = await productIdForTier(env, tier);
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
    // Whether the site is actually selling (the pricing contract's release
    // authority): buy controls render only while this is true, so with
    // SALES_OPEN false no page links into checkout even with keys bound.
    salesOpen: env.SALES_OPEN === "true",
    project: env.SHIPSITE_PROJECT_ID ?? null,
    store: env.WAFFO_STORE_ID ?? null,
    products,
  };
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

  // The buyer's own subscription management: cancel or update the Pro
  // subscription on the payment platform. The buyer identity is the email the
  // settled payment carried — never browser input; a visitor without a
  // granted pass (or a portal that cannot be opened) lands back on the
  // pricing page, never on an error page.
  if (request.method === "GET" && path === "/api/pay/portal") {
    if (isCrawler(request)) return new Response("Not found", { status: 404 });
    const pricing = `${site}/pricing/?portal=none`;
    const { pay, client } = clientFor(env);
    let email = null;
    const token = readPassCookie(request);
    if (token && db) {
      const row = await db
        .prepare(
          `SELECT customer_email FROM shipsite_orders
           WHERE session_key = ? AND status = 'granted'
           ORDER BY granted_at DESC LIMIT 1`
        )
        .bind(token)
        .first();
      const value = String(row?.customer_email ?? "").trim().toLowerCase();
      if (value) email = value;
    }
    if (!client || !env.WAFFO_STORE_ID || !email) return Response.redirect(pricing, 303);
    try {
      const link = await client.auth.createCustomerPortalLink({
        storeId: env.WAFFO_STORE_ID,
        buyerIdentity: email,
      });
      const portalUrl = link?.portalUrl;
      if (!portalUrl) throw new Error("no_portal_url");
      return new Response(null, {
        status: 303,
        headers: { location: portalUrl, "cache-control": "no-store" },
      });
    } catch {
      return Response.redirect(pricing, 303);
    }
  }

  if (request.method === "GET" && path === "/api/pay/checkout") {
    if (isCrawler(request)) return new Response("Not found", { status: 404 });
    // Sales are closed while SALES_OPEN is not "true" (the pricing
    // contract's release authority has public_sales paused): nobody can
    // buy, so every entry into checkout lands back on the pricing page as
    // its coming-soon state — before any order row is written and before
    // any provider session is opened.
    if (env.SALES_OPEN !== "true") {
      return Response.redirect(`${site}/pricing/?checkout=closed`, 303);
    }
    const tierId = (url.searchParams.get("plan") ?? "").trim();
    const tier = PAY_TIERS[tierId];
    const { pay, client } = clientFor(env);
    if (!tier || !client || !env.WAFFO_STORE_ID) {
      // Nothing to sell from here: no live keys (production) or no pass.
      return Response.redirect(`${site}/pricing/?checkout=failed`, 303);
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
    await db
      .prepare(
        `INSERT INTO shipsite_orders
         (id, provider, store_id, project_id, mode, tier, period, status, amount_cents, currency, session_key, from_path, created_at, updated_at)
         VALUES (?, 'waffo', ?, ?, ?, ?, ?, 'pending', ?, ?, ?, ?, ?, ?)`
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
        productId: await productIdForTier(env, tier),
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

// An explicit WAFFO_PRODUCT_<TIER> var in wrangler.toml wins: the product this
// environment charges with (production maps live product ids only, preview
// test ones). An empty or missing var falls back to the store catalog lookup.
function mappedProductId(env, tier) {
  const varName = "WAFFO_PRODUCT_" + String(tier.tier).toUpperCase().replace(/[^A-Z0-9]/g, "_");
  const value = typeof env?.[varName] === "string" ? env[varName].trim() : "";
  return value || null;
}

function productIdForTier(env, tier) {
  const mapped = mappedProductId(env, tier);
  if (mapped) return Promise.resolve(mapped);
  // The product id is resolved against the store's catalog, tagged with this
  // project's tier id; found once per process and cached. A failed lookup is
  // never cached: a product added (or a key bound) after the first attempt is
  // picked up by the next call instead of failing until the isolate dies.
  productIdForTier.cache ??= {};
  const key = `${env.WAFFO_STORE_ID}:${tier.tier}:${payModeTag(env)}`;
  if (!productIdForTier.cache[key]) {
    const lookup = (async () => {
      const { client } = clientFor(env);
      if (!client) throw new Error(`product_unavailable:${tier.tier}`);
      const items = await listStoreProducts(client, env.WAFFO_STORE_ID);
      const found = items.find(
        (p) => matchesTierProduct(p, tier) && String(p?.status ?? "active").toLowerCase() === "active"
      );
      if (!found) throw new Error(`product_missing:${tier.tier}`);
      return found.id;
    })();
    productIdForTier.cache[key] = lookup;
    lookup.catch(() => {
      if (productIdForTier.cache?.[key] === lookup) delete productIdForTier.cache[key];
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

// Refund events: a completed refund revokes the grant at once; a failed
// refund attempt changes nothing. Waffo's real event names are
// refund.succeeded / refund.failed (order.refunded / refund.completed kept
// for older payloads).
const REFUNDED_EVENT_TYPES = new Set(["order.refunded", "refund.completed", "refund.succeeded"]);
const REFUND_FAILED_EVENT_TYPES = new Set(["refund.failed"]);

// Events that mean "this order's money was collected". One-time orders fire
// order.completed; subscriptions fire subscription.activated for the first
// paid period and subscription.payment_succeeded / subscription.renewed /
// subscription.recovered for later charges.
const PAID_EVENT_TYPES = new Set([
  "order.completed",
  "order.paid",
  "subscription.activated",
  "subscription.payment_succeeded",
  "subscription.renewed",
  "subscription.recovered",
]);

// The settled amount of a webhook event, in cents, or null when the event
// carries no amount at all (then the order is verified server-side instead).
// Subscription status events carry the plan price (amount = planPrice.total,
// tax included); payment events carry the charged amount (amount =
// chargedAmount). Newer payloads also expose listPrice.total.
function eventAmountCents(order) {
  for (const value of [order?.amountCents, order?.totalAmountCents]) {
    if (value !== undefined && value !== null && value !== "" && Number.isFinite(Number(value))) {
      return Math.round(Number(value));
    }
  }
  for (const value of [
    order?.amount,
    order?.totalAmount,
    order?.planPrice?.total,
    order?.listPrice?.total,
    order?.chargedAmount,
  ]) {
    if (value === undefined || value === null || value === "") continue;
    const n = Number(value);
    if (Number.isFinite(n)) return Math.round(n * 100);
  }
  return null;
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
    // verifyWebhook takes the X-Waffo-Signature header VALUE ("t=…,v1=…"),
    // never a headers object, and this environment's own key (prod on
    // production, test on preview).
    event = verifyWebhook(raw, request.headers.get("x-waffo-signature"), {
      environment: payEnv(env).environment,
    });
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

  if (REFUND_FAILED_EVENT_TYPES.has(type)) return json({ received: true, refunded: false });
  if (REFUNDED_EVENT_TYPES.has(type)) {
    await db
      .prepare(`UPDATE shipsite_orders SET status = 'refunded', updated_at = ? WHERE id = ? AND status = 'granted'`)
      .bind(new Date().toISOString(), row.id)
      .run();
    return json({ received: true, refunded: true });
  }
  // Subscription events carry the order status under orderStatus (not
  // status); "active" on a subscription event is a paid, live subscription.
  const statusText = String(
    order?.status ?? order?.orderStatus ?? data?.status ?? data?.orderStatus ?? "",
  ).toLowerCase();
  const paid =
    PAID_EVENT_TYPES.has(type) ||
    ["paid", "completed", "succeeded", "complete", "active"].includes(statusText);
  if (!paid) return json({ received: true, matched: true });

  const providerOrderId = String(order?.id ?? order?.orderId ?? data?.orderId ?? "");
  const amountCents = eventAmountCents(order);
  if (amountCents === null) {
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
    amountCents,
  });
  return json({ received: true, granted: outcome.granted, reason: outcome.reason ?? undefined });
}

// The single grant both the webhook and the return verification go through:
// every binding must hold before an order flips from pending to granted, and
// the flip itself is atomic and idempotent — only a pending row updates, so a
// duplicate callback or a retried delivery grants exactly once.
async function grantOrderIfVerified(env, db, row, { order, metadata, providerOrderId, amountCents }) {
  const tier = PAY_TIERS[row.tier];
  const eventCents = Number.isFinite(amountCents) ? amountCents : eventAmountCents(order);
  const amountOk = eventCents === row.amount_cents;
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
          subscriptionOrder { id }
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
  const providerOrderId = String(payment.orderId ?? payment.subscriptionOrder?.id ?? "");
  if (!providerOrderId) return fail("no_order");

  // 2. The original checkout's own subscription order, retrieved with the
  //    same credentials: its store, billing period, product and price
  //    snapshot must all be the ones this row was written with.
  let order = null;
  try {
    const res = await client.graphql.query({
      query: `query ($id: String!) {
        subscriptionOrder(id: $id) {
          id buyerEmail status billingPeriod
          priceSnapshot { currency specialPhase { subtotal taxAmount total } regularPhase { subtotal taxAmount total } }
          subscriptionProduct { id }
          payments { id status snapshotAmountDetails { currency subtotal taxAmount total } }
        }
      }`,
      variables: { id: providerOrderId },
    });
    order = res?.data?.subscriptionOrder ?? res?.subscriptionOrder ?? null;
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
  const orderCents = Math.round(
    Number(order.priceSnapshot?.regularPhase?.total ?? order.priceSnapshot?.total ?? NaN) * 100,
  );
  const payCents = Math.round(Number(payment.snapshotAmountDetails?.total) * 100);
  const settled = (order.payments ?? []).find(
    (p) =>
      p?.id === payment.id &&
      SETTLED_STATUSES.includes(String(p?.status ?? "").toLowerCase()),
  );
  const tier = PAY_TIERS[row.tier];
  const checks = [
    [Boolean(expectedProduct) && order.subscriptionProduct?.id === expectedProduct, "product_mismatch"],
    // Subscription orders carry no testMode flag: the mode binding is the
    // credentials themselves — this environment's client only ever reaches
    // its own mode's data, and the row must have been written for this mode.
    [row.mode === payEnv(env).mode, "mode_mismatch"],
    [waffoBillingPeriod(tier.period) === String(order.billingPeriod ?? "").toLowerCase(), "period_mismatch"],
    [
      String(order.priceSnapshot?.currency ?? "").toUpperCase() === String(row.currency ?? "USD").toUpperCase(),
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
