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
  return { tier: row.tier, passId: PAY_TIERS[row.tier]?.passId ?? row.tier, grantedAt: row.granted_at, email: row.customer_email };
}

export async function payStatus(env) {
  const { pay, client } = clientFor(env);
  const products = [];
  if (client) {
    for (const tier of Object.values(PAY_TIERS)) {
      let productId = null;
      try {
        const list = await client.products.listProducts({ storeId: env.WAFFO_STORE_ID });
        const found = (list?.items ?? list ?? []).find(
          (p) => p?.metadata?.shipsite_tier_id === tier.tier || p?.metadata?.shipsite_tier_id === tier.passId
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

  if (request.method === "GET" && path === "/api/pay/checkout") {
    if (isCrawler(request)) return new Response("Not found", { status: 404 });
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
    // Persist the opaque order before the buyer leaves: store, mode, tier,
    // price, and the page to return them to.
    await db
      .prepare(
        `INSERT INTO shipsite_orders
         (id, provider, store_id, mode, tier, period, status, amount_cents, currency, session_key, from_path, created_at, updated_at)
         VALUES (?, 'waffo', ?, ?, ?, ?, 'pending', ?, ?, ?, ?, ?, ?)`
      )
      .bind(
        order.id,
        env.WAFFO_STORE_ID,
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
        productId: productIdForTier(env, tier),
        currency: tier.currency,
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
    if (outcome !== "success" || !row || row.status !== "granted") {
      // Canceled, failed, or still unpaid (the webhook drives the grant): the
      // kept page says which, and polls /api/pay/plan either way.
      const q = outcome === "success" ? "success" : outcome;
      return Response.redirect(`${site}${from}${from.includes("?") ? "&" : "?"}checkout=${q}&order=${orderId}`, 303);
    }
    return Response.redirect(`${site}${from}${from.includes("?") ? "&" : "?"}checkout=success&order=${orderId}`, 303);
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
      const list = await client.products.listProducts({ storeId: env.WAFFO_STORE_ID });
      const items = list?.items ?? list ?? [];
      const found = items.find(
        (p) => p?.metadata?.shipsite_tier_id === tier.tier && (p?.status ?? "active") === "active"
      );
      if (!found) throw new Error(`product_missing:${tier.tier}`);
      return found.id;
    })();
  }
  return productIdForTier.cache[key];
}

function payModeTag(env) {
  return payEnv(env).mode;
}

// Waffo signs its webhooks with its own public key — verifyWebhook checks the
// signature; we check project, store, mode, order and amount before granting.
async function handleWebhook(request, env, ctx) {
  const raw = await request.text();
  let event;
  try {
    event = verifyWebhook(raw, Object.fromEntries(request.headers));
  } catch {
    return json({ error: "bad_signature" }, 400);
  }
  const type = String(event?.type ?? event?.eventType ?? "");
  const order = event?.order ?? event?.data?.order ?? event?.data ?? {};
  const status = String(order?.status ?? "").toLowerCase();
  const paid = ["paid", "completed", "succeeded", "complete"].includes(status) ||
    type === "order.completed" || type === "order.paid";
  const refunded = type === "order.refunded" || status === "refunded";
  const metadata = order?.orderMetadata ?? order?.metadata ?? {};
  const orderId = String(metadata.order_id ?? "");
  if (!orderId) return json({ received: true, matched: false });

  const db = env.DB;
  const row = await db.prepare(`SELECT * FROM shipsite_orders WHERE id = ? LIMIT 1`).bind(orderId).first();
  if (!row) return json({ received: true, matched: false });

  if (refunded) {
    await db
      .prepare(`UPDATE shipsite_orders SET status = 'refunded', updated_at = ? WHERE id = ? AND status = 'granted'`)
      .bind(new Date().toISOString(), orderId)
      .run();
    return json({ received: true, refunded: true });
  }
  if (!paid) return json({ received: true, matched: true });

  // Every binding must hold before the grant: project, store, mode, tier and
  // the approved amount. Anything else stays ungranted.
  const tier = PAY_TIERS[row.tier];
  const amountOk =
    Number(order?.amount ?? order?.totalAmount ?? NaN) === row.amount_cents / 100 ||
    Number(order?.amountCents ?? order?.totalAmountCents ?? NaN) === row.amount_cents;
  const projectOk = !env.SHIPSITE_PROJECT_ID || metadata.shipsite_project_id === env.SHIPSITE_PROJECT_ID;
  const storeOk = String(metadata.store_id ?? row.store_id) === row.store_id;
  const modeOk = String(metadata.mode ?? row.mode) === row.mode;
  if (!tier || !projectOk || !storeOk || !modeOk || !amountOk) {
    await db
      .prepare(`UPDATE shipsite_orders SET status = 'mismatch', updated_at = ? WHERE id = ? AND status = 'pending'`)
      .bind(new Date().toISOString(), orderId)
      .run();
    return json({ received: true, granted: false, reason: "binding_mismatch" });
  }
  const email = String(order?.buyerEmail ?? order?.customerEmail ?? order?.email ?? "").trim().toLowerCase();
  // Atomic idempotent grant: only a pending order flips to granted, exactly once.
  const now = new Date().toISOString();
  const result = await db
    .prepare(
      `UPDATE shipsite_orders
       SET status = 'granted', provider_order_id = ?, customer_email = COALESCE(NULLIF(?, ''), customer_email), granted_at = ?, updated_at = ?
       WHERE id = ? AND status = 'pending'`
    )
    .bind(String(order?.id ?? order?.orderId ?? ""), email, now, now, orderId)
    .run();
  return json({ received: true, granted: (result?.meta?.changes ?? 0) > 0 });
}

export function constantTimeEqual(a, b) {
  const ba = Buffer.from(String(a));
  const bb = Buffer.from(String(b));
  return ba.length === bb.length && timingSafeEqual(ba, bb);
}
