// The site's own /api routes, served from worker.mjs (imported there).
//   POST /api/_site/events  — the site's event stream (page_view, task_start,
//                             task_complete, export …)
//   POST /api/_site/contact — the contact form's messages
// Both store into the D1 database bound as DB in wrangler.toml. Preview and
// production each bind their own database, so QA's rows never reach the
// visitors' data. Anything else on /api answers a small human-readable page,
// not raw JSON: a visitor who opens one of these addresses in a browser gets
// words, and a probe that never existed gets a 405.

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
  let propsJson = "{}";
  if (typeof body.props === "object" && body.props !== null && !Array.isArray(body.props)) {
    try {
      propsJson = JSON.stringify(body.props);
    } catch {
      propsJson = "{}";
    }
  }
  if (propsJson.length > MAX_PROPS_BYTES) propsJson = "{}";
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
// is on a paid plan (not yet — the sign-in and checkout a purchase needs are
// not set up on this Worker), their own limits, and every plan's limits so
// the pricing page and any future checkout quote the same numbers. No prices:
// nothing is on sale, so no product, price or checkout exists to quote.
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
    max_file_mb: 500,
    max_duration_min: 180,
    batch_files: 10,
    processing: "cloud",
    export_formats: ["wav", "mp3"],
    preset_sync: false,
  },
  studio: {
    max_file_mb: 500,
    max_duration_min: 180,
    batch_files: 25,
    processing: "cloud",
    export_formats: ["wav", "mp3", "flac"],
    preset_sync: true,
  },
};

function planAnswer() {
  return {
    paid: false,
    plan: null,
    limits: { ...PLAN_LIMITS.free },
    used: {},
    plans: {
      free: { id: "free", name: "Free", status: "available", limits: { ...PLAN_LIMITS.free } },
      pro: { id: "pro", name: "Pro", status: "coming_soon", limits: { ...PLAN_LIMITS.pro } },
      studio: {
        id: "studio",
        name: "Studio",
        status: "coming_soon",
        limits: { ...PLAN_LIMITS.studio },
      },
    },
  };
}

// ---- Sign-in readiness -----------------------------------------------------
// GET /api/auth/config answers exactly {"sign_in_ready":true|false} and
// nothing else: true only when the Worker holds the owner's Google client id
// AND secret. GET /api/auth/google/start agrees with it, and while no sign-in
// flow exists on this Worker (the plan's first version has no accounts and no
// client is saved), a script call gets 409 {"error":"google_auth_not_configured"}
// and a browser navigation gets a 302 to a page of the site that says so — never
// a raw error page (run_5e0891aa-f74, 2026-12-01). The start route hands no
// visitor to any off-site sign-in provider: the backend reaches no service the
// plan did not choose.
function signInReady(env) {
  return Boolean(
    String(env.GOOGLE_CLIENT_ID ?? "").trim() && String(env.GOOGLE_CLIENT_SECRET ?? "").trim(),
  );
}

function googleStartAnswer(request, env) {
  // No sign-in flow is built on this Worker (the plan's first version has no
  // accounts), so every caller gets the not-ready answer below: a browser
  // never meets a raw error page, and the backend calls no provider at all.
  if ((request.headers.get("accept") ?? "").includes("text/html")) {
    const back = new URL("/?sign_in=google_auth_not_configured", request.url).toString();
    return new Response(null, {
      status: 302,
      headers: { Location: back, "Cache-Control": "no-store" },
    });
  }
  return json({ error: "google_auth_not_configured" }, 409);
}

export async function handleSiteApi(request, env, ctx) {
  const pathname = new URL(request.url).pathname.replace(/\/+$/, "") || "/";
  if (request.method === "POST" && pathname === "/api/_site/events") {
    return storeEvent(request, env, ctx);
  }
  if (request.method === "POST" && pathname === "/api/_site/contact") {
    return storeContact(request, env, ctx);
  }
  if (request.method === "GET" && pathname === "/api/pay/plan") {
    return json(planAnswer(), 200);
  }
  if (request.method === "GET" && pathname === "/api/auth/config") {
    return json({ sign_in_ready: signInReady(env) }, 200);
  }
  if (request.method === "GET" && pathname === "/api/auth/google/start") {
    return googleStartAnswer(request, env);
  }
  return humanFallback();
}
