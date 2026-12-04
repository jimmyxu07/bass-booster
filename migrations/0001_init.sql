-- Bass Booster's own data. Applied by hand with:
--   npx wrangler d1 migrations apply DB --env preview --remote
--   npx wrangler d1 migrations apply DB --env production --remote

-- The site's event stream (page_view, task_start, task_complete, export …).
-- One row per event; rows older than 90 days are deleted by the Worker.
CREATE TABLE IF NOT EXISTS shipsite_events (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  path TEXT NOT NULL DEFAULT '/',
  props TEXT,
  occurred_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_shipsite_events_occurred_at
  ON shipsite_events (occurred_at);

-- Contact-form messages. `payload` holds the form's fields as one JSON object
-- (name, email, message and anything else the form carried); the owner's
-- Studio inbox reads production's table.
CREATE TABLE IF NOT EXISTS shipsite_contact_messages (
  id TEXT PRIMARY KEY,
  path TEXT NOT NULL DEFAULT '/contact/',
  payload TEXT NOT NULL,
  created_at TEXT NOT NULL
);
