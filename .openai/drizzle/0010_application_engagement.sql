CREATE TABLE IF NOT EXISTS application_conversations (
  id TEXT PRIMARY KEY,
  application_id TEXT NOT NULL UNIQUE REFERENCES applications(id) ON DELETE CASCADE,
  organization_id TEXT NOT NULL REFERENCES public_organizations(id) ON DELETE RESTRICT,
  candidate_user_id TEXT NOT NULL REFERENCES app_users(id) ON DELETE RESTRICT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS application_messages (
  id TEXT PRIMARY KEY,
  conversation_id TEXT NOT NULL REFERENCES application_conversations(id) ON DELETE CASCADE,
  sender_user_id TEXT NOT NULL REFERENCES app_users(id) ON DELETE RESTRICT,
  sender_role TEXT NOT NULL CHECK (sender_role IN ('candidate', 'employer')),
  body TEXT NOT NULL CHECK (length(body) BETWEEN 1 AND 2000),
  created_at TEXT NOT NULL,
  read_at TEXT
);

CREATE TABLE IF NOT EXISTS application_employer_notes (
  id TEXT PRIMARY KEY,
  application_id TEXT NOT NULL REFERENCES applications(id) ON DELETE CASCADE,
  organization_id TEXT NOT NULL REFERENCES public_organizations(id) ON DELETE RESTRICT,
  author_user_id TEXT NOT NULL REFERENCES app_users(id) ON DELETE RESTRICT,
  body TEXT NOT NULL CHECK (length(body) BETWEEN 1 AND 2000),
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS interview_proposals (
  id TEXT PRIMARY KEY,
  application_id TEXT NOT NULL REFERENCES applications(id) ON DELETE CASCADE,
  proposed_by_user_id TEXT NOT NULL REFERENCES app_users(id) ON DELETE RESTRICT,
  method TEXT NOT NULL CHECK (method IN ('in_person', 'phone', 'video')),
  location_label TEXT,
  selected_option_id TEXT,
  status TEXT NOT NULL CHECK (status IN ('proposed', 'scheduled', 'declined', 'cancelled')),
  created_at TEXT NOT NULL,
  responded_at TEXT
);

CREATE TABLE IF NOT EXISTS interview_options (
  id TEXT PRIMARY KEY,
  proposal_id TEXT NOT NULL REFERENCES interview_proposals(id) ON DELETE CASCADE,
  starts_at TEXT NOT NULL,
  ends_at TEXT NOT NULL,
  CHECK (ends_at > starts_at)
);

CREATE TABLE IF NOT EXISTS notifications (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
  notification_type TEXT NOT NULL CHECK (notification_type IN ('message_received', 'interview_proposed', 'interview_scheduled', 'interview_declined')),
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  entity_type TEXT NOT NULL CHECK (entity_type = 'application'),
  entity_id TEXT NOT NULL REFERENCES applications(id) ON DELETE CASCADE,
  read_at TEXT,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_application_messages_conversation_created
ON application_messages(conversation_id, created_at, id);

CREATE INDEX IF NOT EXISTS idx_application_messages_sender_created
ON application_messages(sender_user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_application_employer_notes_application_created
ON application_employer_notes(application_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_interview_proposals_application_created
ON interview_proposals(application_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_interview_options_proposal_start
ON interview_options(proposal_id, starts_at);

CREATE INDEX IF NOT EXISTS idx_notifications_user_unread_created
ON notifications(user_id, read_at, created_at DESC);

PRAGMA optimize;
