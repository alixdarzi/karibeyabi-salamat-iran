CREATE TABLE IF NOT EXISTS abuse_reports (
  id TEXT PRIMARY KEY,
  reporter_user_id TEXT NOT NULL REFERENCES app_users(id) ON DELETE RESTRICT,
  target_type TEXT NOT NULL CHECK (target_type IN ('job', 'message')),
  target_id TEXT NOT NULL,
  job_id TEXT NOT NULL REFERENCES public_jobs(id) ON DELETE RESTRICT,
  organization_id TEXT NOT NULL REFERENCES public_organizations(id) ON DELETE RESTRICT,
  application_id TEXT REFERENCES applications(id) ON DELETE RESTRICT,
  conversation_id TEXT REFERENCES application_conversations(id) ON DELETE RESTRICT,
  message_id TEXT REFERENCES application_messages(id) ON DELETE RESTRICT,
  reason_code TEXT NOT NULL CHECK (reason_code IN ('misleading_information', 'privacy_violation', 'harassment', 'payment_request', 'unrelated_documents', 'impersonation', 'other')),
  details TEXT CHECK (details IS NULL OR length(details) BETWEEN 1 AND 1000),
  priority TEXT NOT NULL CHECK (priority IN ('normal', 'high', 'urgent')),
  status TEXT NOT NULL CHECK (status IN ('open', 'closed')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  resolved_at TEXT,
  resolution_action_id TEXT,
  CHECK (
    (target_type = 'job' AND target_id = job_id AND application_id IS NULL AND conversation_id IS NULL AND message_id IS NULL)
    OR
    (target_type = 'message' AND target_id = message_id AND application_id IS NOT NULL AND conversation_id IS NOT NULL AND message_id IS NOT NULL)
  ),
  CHECK (
    (status = 'open' AND resolved_at IS NULL AND resolution_action_id IS NULL)
    OR
    (status = 'closed' AND resolved_at IS NOT NULL AND resolution_action_id IS NOT NULL)
  )
);

CREATE TABLE IF NOT EXISTS abuse_report_actions (
  id TEXT PRIMARY KEY,
  report_id TEXT NOT NULL REFERENCES abuse_reports(id) ON DELETE CASCADE,
  actor_user_id TEXT NOT NULL REFERENCES app_users(id) ON DELETE RESTRICT,
  action TEXT NOT NULL CHECK (action IN ('view_message', 'close', 'hide_job', 'suspend_organization')),
  reason TEXT NOT NULL CHECK (length(reason) BETWEEN 8 AND 500),
  occurred_at TEXT NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_abuse_reports_reporter_open_target
ON abuse_reports(reporter_user_id, target_type, target_id)
WHERE status = 'open';

CREATE INDEX IF NOT EXISTS idx_abuse_reports_open_priority_time
ON abuse_reports(status, priority, created_at, id);

CREATE INDEX IF NOT EXISTS idx_abuse_reports_organization_time
ON abuse_reports(organization_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_abuse_report_actions_report_time
ON abuse_report_actions(report_id, occurred_at DESC, id DESC);

PRAGMA optimize;
