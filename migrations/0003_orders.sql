-- Orders and grants for the paid tiers (Waffo checkout).
CREATE TABLE IF NOT EXISTS shipsite_orders (
  id TEXT PRIMARY KEY,
  provider TEXT NOT NULL DEFAULT 'waffo',
  store_id TEXT NOT NULL,
  mode TEXT NOT NULL,
  tier TEXT NOT NULL,
  period TEXT NOT NULL DEFAULT 'monthly',
  price_id TEXT,
  status TEXT NOT NULL DEFAULT 'pending',
  amount_cents INTEGER,
  currency TEXT,
  provider_order_id TEXT,
  provider_checkout_id TEXT,
  session_key TEXT,
  customer_email TEXT,
  granted_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_orders_provider_order ON shipsite_orders (provider_order_id);
CREATE INDEX IF NOT EXISTS idx_orders_session ON shipsite_orders (session_key);
CREATE INDEX IF NOT EXISTS idx_orders_tier_status ON shipsite_orders (tier, status);
