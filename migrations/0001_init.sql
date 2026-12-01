-- Initial schema for the site's own API routes (worker.mjs → backend/site-api.mjs).
-- Mirrors the runtime SCHEMA_SQL in backend/site-api.mjs so a fresh database
-- converges to the same shape (`wrangler d1 migrations apply DB --remote`).
-- Both this site's databases were migrated with these tables on 2026-11-28;
-- the contact store is shipsite_contact_messages (one JSON payload per
-- message), which is the name the code reads and writes.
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
