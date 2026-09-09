CREATE TABLE IF NOT EXISTS organization_branch_private (
  branch_id TEXT PRIMARY KEY REFERENCES public_organization_branches(id) ON DELETE CASCADE,
  organization_id TEXT NOT NULL REFERENCES public_organizations(id) ON DELETE CASCADE,
  city_id TEXT NOT NULL,
  address_private TEXT,
  latitude_private REAL,
  longitude_private REAL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS employer_job_details (
  job_id TEXT PRIMARY KEY REFERENCES public_jobs(id) ON DELETE CASCADE,
  created_by_user_id TEXT NOT NULL REFERENCES app_users(id) ON DELETE RESTRICT,
  branch_id TEXT NOT NULL REFERENCES public_organization_branches(id) ON DELETE RESTRICT,
  primary_occupation TEXT NOT NULL,
  alternative_occupations_json TEXT NOT NULL DEFAULT '[]',
  specialty TEXT,
  service_line TEXT,
  professional_role TEXT,
  workplace_type TEXT NOT NULL,
  employment_type TEXT NOT NULL,
  shift_text TEXT NOT NULL,
  schedule_json TEXT NOT NULL DEFAULT '{}',
  openings INTEGER NOT NULL CHECK (openings BETWEEN 1 AND 99),
  degree TEXT,
  experience TEXT,
  plan_status TEXT,
  requires_location_license INTEGER NOT NULL DEFAULT 0 CHECK (requires_location_license IN (0, 1)),
  license_area TEXT,
  skills_json TEXT NOT NULL DEFAULT '[]',
  responsibilities TEXT NOT NULL,
  special_conditions_json TEXT NOT NULL DEFAULT '{}',
  compensation_json TEXT NOT NULL DEFAULT '{}',
  benefits_json TEXT NOT NULL DEFAULT '[]',
  resume_required INTEGER NOT NULL DEFAULT 1 CHECK (resume_required IN (0, 1)),
  credential_required INTEGER NOT NULL DEFAULT 0 CHECK (credential_required IN (0, 1)),
  private_address_snapshot TEXT,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS organization_entitlements (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES public_organizations(id) ON DELETE CASCADE,
  entitlement_type TEXT NOT NULL CHECK (entitlement_type IN ('active_job_slot', 'job_extension', 'featured_job')),
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  starts_at TEXT NOT NULL,
  ends_at TEXT,
  granted_by_staff_user_id TEXT REFERENCES app_users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL,
  CHECK (ends_at IS NULL OR ends_at > starts_at)
);

CREATE INDEX IF NOT EXISTS idx_organization_branch_private_organization
ON organization_branch_private(organization_id, branch_id);

CREATE INDEX IF NOT EXISTS idx_employer_job_details_branch
ON employer_job_details(branch_id, updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_organization_entitlements_active
ON organization_entitlements(organization_id, entitlement_type, starts_at, ends_at);

CREATE UNIQUE INDEX IF NOT EXISTS uq_app_organization_owner_user
ON app_organization_memberships(user_id)
WHERE member_role = 'owner' AND member_status IN ('invited', 'active');

PRAGMA optimize;
