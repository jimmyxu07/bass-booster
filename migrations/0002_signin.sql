-- Sign-in with the owner's own Google client (GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET).
-- Applied by hand with:
--   npx wrangler d1 migrations apply DB --env preview --remote
--   npx wrangler d1 migrations apply DB --env production --remote

-- One row per Google account that has signed in. `google_sub` is Google's
-- stable subject id from the verified id_token; email/name are refreshed on
-- every sign-in.
CREATE TABLE IF NOT EXISTS shipsite_accounts (
  id TEXT PRIMARY KEY,
  google_sub TEXT NOT NULL UNIQUE,
  email TEXT,
  name TEXT,
  created_at TEXT NOT NULL,
  last_seen_at TEXT NOT NULL
);

-- One row per active session. `token_hash` is the SHA-256 of the opaque
-- token the shipsite_session cookie carries; rows past expires_at are
-- deleted by the Worker.
CREATE TABLE IF NOT EXISTS shipsite_sessions (
  id TEXT PRIMARY KEY,
  token_hash TEXT NOT NULL UNIQUE,
  user_sub TEXT NOT NULL,
  user_email TEXT,
  expires_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_shipsite_sessions_expires_at
  ON shipsite_sessions (expires_at);
