CREATE TABLE IF NOT EXISTS market_conversations (
  id TEXT PRIMARY KEY,
  listing_id TEXT NOT NULL REFERENCES market_listings(id) ON DELETE CASCADE,
  starter_user_id TEXT NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
  owner_user_id TEXT NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
  last_message_id TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  CHECK (starter_user_id <> owner_user_id),
  UNIQUE (listing_id, starter_user_id)
);

CREATE TABLE IF NOT EXISTS market_messages (
  id TEXT PRIMARY KEY,
  conversation_id TEXT NOT NULL REFERENCES market_conversations(id) ON DELETE CASCADE,
  sender_user_id TEXT NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
  sender_role TEXT NOT NULL CHECK (sender_role IN ('owner', 'interested')),
  body TEXT NOT NULL CHECK (length(body) BETWEEN 1 AND 2000),
  created_at TEXT NOT NULL,
  read_at TEXT
);

CREATE TABLE IF NOT EXISTS market_message_reports (
  id TEXT PRIMARY KEY,
  message_id TEXT NOT NULL REFERENCES market_messages(id) ON DELETE CASCADE,
  conversation_id TEXT NOT NULL REFERENCES market_conversations(id) ON DELETE CASCADE,
  listing_id TEXT NOT NULL REFERENCES market_listings(id) ON DELETE CASCADE,
  reporter_user_id TEXT NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
  reason_code TEXT NOT NULL CHECK (reason_code IN ('misleading_information', 'privacy_violation', 'harassment', 'payment_request', 'impersonation', 'other')),
  details TEXT,
  priority TEXT NOT NULL CHECK (priority IN ('normal', 'high', 'urgent')),
  status TEXT NOT NULL CHECK (status IN ('open', 'closed')),
  resolution_action_id TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS market_message_report_actions (
  id TEXT PRIMARY KEY,
  report_id TEXT NOT NULL REFERENCES market_message_reports(id) ON DELETE CASCADE,
  actor_user_id TEXT NOT NULL REFERENCES app_users(id) ON DELETE RESTRICT,
  action TEXT NOT NULL CHECK (action IN ('view_message', 'close')),
  reason TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_market_conversations_owner_time
ON market_conversations(owner_user_id, updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_market_conversations_starter_time
ON market_conversations(starter_user_id, updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_market_messages_conversation_time
ON market_messages(conversation_id, created_at, id);

CREATE UNIQUE INDEX IF NOT EXISTS uq_market_message_reports_open
ON market_message_reports(reporter_user_id, message_id)
WHERE status = 'open';

CREATE INDEX IF NOT EXISTS idx_market_message_reports_open_priority
ON market_message_reports(status, priority, created_at, id);

CREATE INDEX IF NOT EXISTS idx_market_message_report_actions_report_time
ON market_message_report_actions(report_id, created_at DESC, id DESC);

PRAGMA optimize;
