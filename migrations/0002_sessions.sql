-- Visitor sessions for Google sign-in. A signed-in visitor holds the raw
-- token in the shipsite_session cookie; this table stores only the SHA-256
-- hash of it, so a database dump never carries a live token. QA's test buyers
-- are signed in by inserting a row here and sending the raw token in the
-- shipsite_session cookie, so the column set and names are a contract.
-- The API also self-initializes both tables idempotently.
CREATE TABLE IF NOT EXISTS shipsite_sessions (
  id TEXT PRIMARY KEY,
  token_hash TEXT NOT NULL,
  user_sub TEXT NOT NULL,
  user_email TEXT NOT NULL,
  expires_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS shipsite_sessions_token ON shipsite_sessions (token_hash);

-- The plan a visitor's account holds; the payment webhook updates it.
CREATE TABLE IF NOT EXISTS shipsite_accounts (
  user_sub TEXT PRIMARY KEY,
  user_email TEXT NOT NULL,
  plan TEXT NOT NULL DEFAULT 'free',
  updated_at TEXT NOT NULL
);
