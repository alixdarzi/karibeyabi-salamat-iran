ALTER TABLE market_listings ADD COLUMN last_submission_action_id TEXT;
ALTER TABLE market_listings ADD COLUMN last_moderation_event_id TEXT;

CREATE TABLE private_download_tickets_v2 (
  id TEXT PRIMARY KEY,
  file_id TEXT NOT NULL REFERENCES private_files(id) ON DELETE CASCADE,
  viewer_user_id TEXT NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  resource_type TEXT NOT NULL CHECK (resource_type IN ('owned_resume', 'application_resume', 'credential_evidence', 'market_listing_file')),
  resource_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  consumed_at TEXT,
  creation_access_event_id TEXT NOT NULL,
  consumption_access_event_id TEXT,
  CHECK (expires_at > created_at)
);

INSERT INTO private_download_tickets_v2
  (id, file_id, viewer_user_id, token_hash, resource_type, resource_id,
   created_at, expires_at, consumed_at, creation_access_event_id, consumption_access_event_id)
SELECT id, file_id, viewer_user_id, token_hash, resource_type, resource_id,
       created_at, expires_at, consumed_at, creation_access_event_id, consumption_access_event_id
FROM private_download_tickets;

DROP TABLE private_download_tickets;
ALTER TABLE private_download_tickets_v2 RENAME TO private_download_tickets;

CREATE TABLE private_file_access_events_v2 (
  id TEXT PRIMARY KEY,
  file_id TEXT NOT NULL REFERENCES private_files(id) ON DELETE RESTRICT,
  viewer_user_id TEXT NOT NULL REFERENCES app_users(id) ON DELETE RESTRICT,
  action TEXT NOT NULL CHECK (action IN ('download_ticket_created', 'download_completed')),
  resource_type TEXT NOT NULL CHECK (resource_type IN ('owned_resume', 'application_resume', 'credential_evidence', 'market_listing_file')),
  resource_id TEXT NOT NULL,
  occurred_at TEXT NOT NULL
);

INSERT INTO private_file_access_events_v2
  (id, file_id, viewer_user_id, action, resource_type, resource_id, occurred_at)
SELECT id, file_id, viewer_user_id, action, resource_type, resource_id, occurred_at
FROM private_file_access_events;

DROP TABLE private_file_access_events;
ALTER TABLE private_file_access_events_v2 RENAME TO private_file_access_events;

CREATE INDEX IF NOT EXISTS idx_private_download_tickets_viewer_active
ON private_download_tickets(viewer_user_id, expires_at)
WHERE consumed_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_private_file_access_events_file_time
ON private_file_access_events(file_id, occurred_at DESC, id DESC);

CREATE INDEX IF NOT EXISTS idx_private_file_access_events_viewer_time
ON private_file_access_events(viewer_user_id, occurred_at DESC, id DESC);

CREATE INDEX IF NOT EXISTS idx_market_listings_owner_status_time
ON market_listings(owner_user_id, status, updated_at DESC);

PRAGMA optimize;
