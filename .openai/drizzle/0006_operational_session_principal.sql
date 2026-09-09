CREATE TABLE IF NOT EXISTS app_sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  revoked_at TEXT,
  last_seen_at TEXT,
  CHECK (expires_at > created_at)
);

CREATE TABLE IF NOT EXISTS app_organization_memberships (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES public_organizations(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
  member_role TEXT NOT NULL CHECK (member_role IN ('owner', 'recruiter')),
  member_status TEXT NOT NULL CHECK (member_status IN ('invited', 'active', 'revoked')),
  invited_at TEXT NOT NULL,
  joined_at TEXT,
  revoked_at TEXT,
  UNIQUE (organization_id, user_id)
);

CREATE TABLE IF NOT EXISTS app_staff_assignments (
  user_id TEXT NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
  staff_role TEXT NOT NULL CHECK (staff_role IN ('admin', 'moderator', 'support')),
  granted_at TEXT NOT NULL,
  revoked_at TEXT,
  PRIMARY KEY (user_id, staff_role)
);

CREATE INDEX IF NOT EXISTS idx_app_sessions_token_active
ON app_sessions(token_hash, expires_at)
WHERE revoked_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_app_organization_memberships_user_active
ON app_organization_memberships(user_id, organization_id)
WHERE member_status = 'active';

CREATE INDEX IF NOT EXISTS idx_app_staff_assignments_user_active
ON app_staff_assignments(user_id, staff_role)
WHERE revoked_at IS NULL;

PRAGMA optimize;
