CREATE TABLE IF NOT EXISTS private_upload_tickets (
  id TEXT PRIMARY KEY,
  file_id TEXT NOT NULL UNIQUE REFERENCES private_files(id) ON DELETE CASCADE,
  owner_user_id TEXT NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  consumed_at TEXT,
  CHECK (expires_at > created_at)
);

CREATE INDEX IF NOT EXISTS idx_private_upload_tickets_owner_active
ON private_upload_tickets(owner_user_id, expires_at)
WHERE consumed_at IS NULL;

PRAGMA optimize;
