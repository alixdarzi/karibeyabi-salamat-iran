CREATE TABLE IF NOT EXISTS market_listing_reports (
  id TEXT PRIMARY KEY,
  listing_id TEXT NOT NULL REFERENCES market_listings(id) ON DELETE CASCADE,
  reporter_user_id TEXT NOT NULL REFERENCES app_users(id) ON DELETE RESTRICT,
  reason_code TEXT NOT NULL CHECK (reason_code IN ('misleading_information', 'unsafe_equipment', 'suspected_counterfeit', 'ownership_or_authority', 'space_use_or_license', 'privacy_violation', 'payment_request', 'other')),
  details TEXT CHECK (details IS NULL OR length(details) <= 1000),
  priority TEXT NOT NULL CHECK (priority IN ('normal', 'high', 'urgent')),
  status TEXT NOT NULL CHECK (status IN ('open', 'closed')),
  resolution_action_id TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  resolved_at TEXT
);

CREATE TABLE IF NOT EXISTS market_listing_report_actions (
  id TEXT PRIMARY KEY,
  report_id TEXT NOT NULL REFERENCES market_listing_reports(id) ON DELETE CASCADE,
  actor_user_id TEXT NOT NULL REFERENCES app_users(id) ON DELETE RESTRICT,
  action TEXT NOT NULL CHECK (action IN ('close', 'hide_listing')),
  reason TEXT NOT NULL CHECK (length(reason) BETWEEN 8 AND 500),
  created_at TEXT NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_market_listing_reports_open
ON market_listing_reports(reporter_user_id, listing_id)
WHERE status = 'open';

CREATE INDEX IF NOT EXISTS idx_market_listing_reports_open_priority
ON market_listing_reports(status, priority, created_at, id);

CREATE INDEX IF NOT EXISTS idx_market_listing_report_actions_report_time
ON market_listing_report_actions(report_id, created_at DESC, id DESC);

PRAGMA optimize;
