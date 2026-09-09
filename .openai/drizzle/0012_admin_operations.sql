CREATE TABLE IF NOT EXISTS admin_job_moderation (
  job_id TEXT PRIMARY KEY REFERENCES public_jobs(id) ON DELETE CASCADE,
  moderation_status TEXT NOT NULL CHECK (moderation_status IN ('approved', 'needs_changes', 'hidden', 'rejected')),
  reason TEXT NOT NULL CHECK (length(reason) BETWEEN 8 AND 500),
  moderated_by_staff_user_id TEXT NOT NULL REFERENCES app_users(id) ON DELETE RESTRICT,
  moderated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS organization_entitlement_revocations (
  entitlement_id TEXT PRIMARY KEY REFERENCES organization_entitlements(id) ON DELETE CASCADE,
  revoked_by_staff_user_id TEXT NOT NULL REFERENCES app_users(id) ON DELETE RESTRICT,
  reason TEXT NOT NULL CHECK (length(reason) BETWEEN 8 AND 500),
  revoked_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS admin_audit_logs (
  id TEXT PRIMARY KEY,
  actor_user_id TEXT NOT NULL REFERENCES app_users(id) ON DELETE RESTRICT,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL CHECK (entity_type IN ('job', 'organization', 'entitlement')),
  entity_id TEXT NOT NULL,
  entity_label TEXT NOT NULL,
  reason TEXT NOT NULL CHECK (length(reason) BETWEEN 8 AND 500),
  metadata_json TEXT NOT NULL DEFAULT '{}',
  occurred_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_admin_job_moderation_status_time
ON admin_job_moderation(moderation_status, moderated_at DESC);

CREATE INDEX IF NOT EXISTS idx_entitlement_revocations_time
ON organization_entitlement_revocations(revoked_at DESC);

CREATE INDEX IF NOT EXISTS idx_admin_audit_logs_time
ON admin_audit_logs(occurred_at DESC, id DESC);

CREATE INDEX IF NOT EXISTS idx_admin_audit_logs_entity
ON admin_audit_logs(entity_type, entity_id, occurred_at DESC);

PRAGMA optimize;
