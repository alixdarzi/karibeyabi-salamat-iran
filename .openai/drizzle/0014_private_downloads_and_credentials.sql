CREATE TABLE IF NOT EXISTS candidate_credentials (
  id TEXT PRIMARY KEY,
  candidate_profile_id TEXT NOT NULL REFERENCES candidate_profiles(id) ON DELETE CASCADE,
  credential_type TEXT NOT NULL CHECK (credential_type IN ('professional_license', 'degree', 'plan_completion', 'other')),
  label TEXT NOT NULL CHECK (length(label) BETWEEN 2 AND 120),
  license_number TEXT CHECK (license_number IS NULL OR length(license_number) BETWEEN 2 AND 80),
  expires_on TEXT,
  evidence_file_id TEXT NOT NULL UNIQUE REFERENCES private_files(id) ON DELETE RESTRICT,
  review_status TEXT NOT NULL CHECK (review_status IN ('pending', 'verified', 'needs_correction', 'rejected')),
  submitted_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  reviewed_by_staff_user_id TEXT REFERENCES app_users(id) ON DELETE RESTRICT,
  reviewed_at TEXT,
  review_reason TEXT CHECK (review_reason IS NULL OR length(review_reason) BETWEEN 8 AND 500),
  last_review_action_id TEXT,
  CHECK (
    (review_status = 'pending' AND reviewed_by_staff_user_id IS NULL AND reviewed_at IS NULL AND review_reason IS NULL AND last_review_action_id IS NULL)
    OR
    (review_status <> 'pending' AND reviewed_by_staff_user_id IS NOT NULL AND reviewed_at IS NOT NULL AND review_reason IS NOT NULL AND last_review_action_id IS NOT NULL)
  )
);

CREATE TABLE IF NOT EXISTS credential_review_actions (
  id TEXT PRIMARY KEY,
  credential_id TEXT NOT NULL REFERENCES candidate_credentials(id) ON DELETE CASCADE,
  actor_user_id TEXT NOT NULL REFERENCES app_users(id) ON DELETE RESTRICT,
  action TEXT NOT NULL CHECK (action IN ('approve', 'request_changes', 'reject')),
  reason TEXT NOT NULL CHECK (length(reason) BETWEEN 8 AND 500),
  occurred_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS private_download_tickets (
  id TEXT PRIMARY KEY,
  file_id TEXT NOT NULL REFERENCES private_files(id) ON DELETE CASCADE,
  viewer_user_id TEXT NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  resource_type TEXT NOT NULL CHECK (resource_type IN ('owned_resume', 'application_resume', 'credential_evidence')),
  resource_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  consumed_at TEXT,
  creation_access_event_id TEXT NOT NULL,
  consumption_access_event_id TEXT,
  CHECK (expires_at > created_at)
);

CREATE TABLE IF NOT EXISTS private_file_access_events (
  id TEXT PRIMARY KEY,
  file_id TEXT NOT NULL REFERENCES private_files(id) ON DELETE RESTRICT,
  viewer_user_id TEXT NOT NULL REFERENCES app_users(id) ON DELETE RESTRICT,
  action TEXT NOT NULL CHECK (action IN ('download_ticket_created', 'download_completed')),
  resource_type TEXT NOT NULL CHECK (resource_type IN ('owned_resume', 'application_resume', 'credential_evidence')),
  resource_id TEXT NOT NULL,
  occurred_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_candidate_credentials_profile_time
ON candidate_credentials(candidate_profile_id, submitted_at DESC, id DESC);

CREATE INDEX IF NOT EXISTS idx_candidate_credentials_review_queue
ON candidate_credentials(review_status, submitted_at, id);

CREATE INDEX IF NOT EXISTS idx_credential_review_actions_credential_time
ON credential_review_actions(credential_id, occurred_at DESC, id DESC);

CREATE INDEX IF NOT EXISTS idx_private_download_tickets_viewer_active
ON private_download_tickets(viewer_user_id, expires_at)
WHERE consumed_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_private_file_access_events_file_time
ON private_file_access_events(file_id, occurred_at DESC, id DESC);

CREATE INDEX IF NOT EXISTS idx_private_file_access_events_viewer_time
ON private_file_access_events(viewer_user_id, occurred_at DESC, id DESC);

PRAGMA optimize;
