BEGIN;

CREATE TABLE users (
  id uuid PRIMARY KEY,
  mobile_e164 text NOT NULL UNIQUE CHECK (mobile_e164 ~ '^\+989[0-9]{9}$'),
  status text NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'suspended', 'deletion_pending', 'anonymized')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deletion_requested_at timestamptz
);

CREATE TABLE user_account_roles (
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('candidate', 'employer')),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, role)
);

CREATE TABLE staff_assignments (
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('admin', 'moderator', 'support')),
  granted_by_user_id uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  revoked_at timestamptz,
  PRIMARY KEY (user_id, role)
);

CREATE TABLE otp_challenges (
  id uuid PRIMARY KEY,
  mobile_e164 text NOT NULL CHECK (mobile_e164 ~ '^\+989[0-9]{9}$'),
  code_hash text NOT NULL,
  failed_attempts smallint NOT NULL DEFAULT 0 CHECK (failed_attempts BETWEEN 0 AND 20),
  created_at timestamptz NOT NULL,
  expires_at timestamptz NOT NULL,
  next_send_at timestamptz NOT NULL,
  consumed_at timestamptz,
  CHECK (expires_at > created_at),
  CHECK (next_send_at > created_at)
);

CREATE INDEX otp_challenges_mobile_created_idx
  ON otp_challenges (mobile_e164, created_at DESC);

CREATE TABLE sessions (
  id uuid PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash text NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz,
  last_seen_at timestamptz,
  CHECK (expires_at > created_at)
);

CREATE INDEX sessions_user_active_idx
  ON sessions (user_id, expires_at DESC)
  WHERE revoked_at IS NULL;

CREATE TABLE candidate_profiles (
  id uuid PRIMARY KEY,
  user_id uuid NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  display_name text,
  occupation_id uuid,
  specialty_ids jsonb NOT NULL DEFAULT '[]'::jsonb,
  service_line_ids jsonb NOT NULL DEFAULT '[]'::jsonb,
  education jsonb NOT NULL DEFAULT '[]'::jsonb,
  work_experience jsonb NOT NULL DEFAULT '[]'::jsonb,
  skills jsonb NOT NULL DEFAULT '[]'::jsonb,
  preferred_employment_types jsonb NOT NULL DEFAULT '[]'::jsonb,
  preferred_shifts jsonb NOT NULL DEFAULT '[]'::jsonb,
  expected_compensation jsonb,
  available_from date,
  birth_date date,
  gender text CHECK (gender IS NULL OR gender IN ('woman', 'man', 'other', 'prefer_not_to_say')),
  marital_status text CHECK (marital_status IS NULL OR marital_status IN ('single', 'married', 'other', 'prefer_not_to_say')),
  photo_file_id uuid,
  completion_percent smallint NOT NULL DEFAULT 0 CHECK (completion_percent BETWEEN 0 AND 100),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE organizations (
  id uuid PRIMARY KEY,
  legal_name text NOT NULL,
  public_name text NOT NULL,
  type text NOT NULL,
  description text,
  logo_file_id uuid,
  verification_status text NOT NULL DEFAULT 'not_submitted'
    CHECK (verification_status IN ('not_submitted', 'pending', 'verified', 'needs_correction', 'rejected')),
  phone_e164 text CHECK (phone_e164 IS NULL OR phone_e164 ~ '^\+98[0-9]{10}$'),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE organization_members (
  id uuid PRIMARY KEY,
  organization_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('owner', 'recruiter')),
  status text NOT NULL CHECK (status IN ('invited', 'active', 'revoked')),
  invited_at timestamptz NOT NULL DEFAULT now(),
  joined_at timestamptz,
  revoked_at timestamptz,
  UNIQUE (organization_id, user_id)
);

CREATE INDEX organization_members_user_active_idx
  ON organization_members (user_id, organization_id)
  WHERE status = 'active';

CREATE TABLE organization_locations (
  id uuid PRIMARY KEY,
  organization_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  label text NOT NULL,
  province_code text NOT NULL,
  city_code text NOT NULL,
  district text,
  address_private text,
  latitude numeric(9, 6),
  longitude numeric(9, 6),
  show_approximate_map boolean NOT NULL DEFAULT false,
  public_latitude numeric(9, 6) CHECK (public_latitude IS NULL OR public_latitude BETWEEN -90 AND 90),
  public_longitude numeric(9, 6) CHECK (public_longitude IS NULL OR public_longitude BETWEEN -180 AND 180),
  public_precision text NOT NULL DEFAULT 'district'
    CHECK (public_precision IN ('city', 'district')),
  is_public_facility boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (
    show_approximate_map = false
    OR (public_latitude IS NOT NULL AND public_longitude IS NOT NULL)
  )
);

CREATE TABLE jobs (
  id uuid PRIMARY KEY,
  organization_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  location_id uuid NOT NULL REFERENCES organization_locations(id),
  created_by_member_id uuid NOT NULL REFERENCES organization_members(id),
  title text NOT NULL,
  primary_occupation_id uuid NOT NULL,
  accepted_occupation_ids jsonb NOT NULL DEFAULT '[]'::jsonb,
  specialty_ids jsonb NOT NULL DEFAULT '[]'::jsonb,
  service_line_ids jsonb NOT NULL DEFAULT '[]'::jsonb,
  professional_capacity_ids jsonb NOT NULL DEFAULT '[]'::jsonb,
  employment_type text NOT NULL,
  schedule jsonb NOT NULL DEFAULT '[]'::jsonb,
  shifts jsonb NOT NULL DEFAULT '[]'::jsonb,
  compensation jsonb NOT NULL,
  openings smallint NOT NULL DEFAULT 1 CHECK (openings BETWEEN 1 AND 999),
  minimum_experience_months integer CHECK (minimum_experience_months IS NULL OR minimum_experience_months >= 0),
  required_degree text,
  required_license_ids jsonb NOT NULL DEFAULT '[]'::jsonb,
  responsibilities text NOT NULL,
  benefits jsonb NOT NULL DEFAULT '[]'::jsonb,
  requirements jsonb NOT NULL DEFAULT '[]'::jsonb,
  status text NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft', 'published_pending_review', 'active_verified', 'paused', 'expired', 'closed', 'removed')),
  published_at timestamptz,
  expires_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX jobs_public_search_idx
  ON jobs (status, published_at DESC, organization_id);

CREATE TABLE private_files (
  id uuid PRIMARY KEY,
  owner_user_id uuid NOT NULL REFERENCES users(id),
  purpose text NOT NULL
    CHECK (purpose IN ('resume', 'professional_credential', 'identity_evidence', 'candidate_photo', 'application_answer', 'message_attachment')),
  object_key text NOT NULL UNIQUE,
  original_filename text NOT NULL,
  content_type text NOT NULL,
  size_bytes bigint NOT NULL CHECK (size_bytes > 0),
  sha256 text NOT NULL CHECK (sha256 ~ '^[a-f0-9]{64}$'),
  scan_status text NOT NULL DEFAULT 'pending'
    CHECK (scan_status IN ('pending', 'clean', 'blocked', 'failed')),
  scanner_reference text,
  created_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz
);

ALTER TABLE candidate_profiles
  ADD CONSTRAINT candidate_profiles_photo_file_fk
  FOREIGN KEY (photo_file_id) REFERENCES private_files(id);

ALTER TABLE organizations
  ADD CONSTRAINT organizations_logo_file_fk
  FOREIGN KEY (logo_file_id) REFERENCES private_files(id);

CREATE TABLE resume_versions (
  id uuid PRIMARY KEY,
  candidate_profile_id uuid NOT NULL REFERENCES candidate_profiles(id) ON DELETE CASCADE,
  file_id uuid NOT NULL REFERENCES private_files(id),
  original_filename text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  is_current boolean NOT NULL DEFAULT true
);

CREATE UNIQUE INDEX resume_versions_one_current_idx
  ON resume_versions (candidate_profile_id)
  WHERE is_current = true;

CREATE TABLE applications (
  id uuid PRIMARY KEY,
  job_id uuid NOT NULL REFERENCES jobs(id),
  candidate_user_id uuid NOT NULL REFERENCES users(id),
  resume_version_id uuid NOT NULL REFERENCES resume_versions(id),
  profile_snapshot jsonb NOT NULL,
  status text NOT NULL DEFAULT 'submitted'
    CHECK (status IN ('submitted', 'viewed', 'under_review', 'interview_proposed', 'interview_scheduled', 'selected', 'rejected', 'withdrawn')),
  hiring_confirmation text NOT NULL DEFAULT 'not_applicable'
    CHECK (hiring_confirmation IN ('not_applicable', 'pending_candidate', 'confirmed', 'declined')),
  submitted_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  withdrawn_at timestamptz,
  UNIQUE (job_id, candidate_user_id)
);

CREATE INDEX applications_candidate_recent_idx
  ON applications (candidate_user_id, submitted_at DESC);

CREATE INDEX applications_job_recent_idx
  ON applications (job_id, submitted_at DESC);

CREATE TABLE file_access_events (
  id uuid PRIMARY KEY,
  file_id uuid NOT NULL REFERENCES private_files(id),
  viewer_user_id uuid NOT NULL REFERENCES users(id),
  action text NOT NULL CHECK (action IN ('upload_ticket_created', 'download_ticket_created', 'deleted')),
  context_entity_type text,
  context_entity_id uuid,
  occurred_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX file_access_events_file_time_idx
  ON file_access_events (file_id, occurred_at DESC);

CREATE TABLE audit_logs (
  id uuid PRIMARY KEY,
  actor_user_id uuid REFERENCES users(id),
  actor_staff_role text CHECK (actor_staff_role IS NULL OR actor_staff_role IN ('admin', 'moderator', 'support')),
  action text NOT NULL,
  entity_type text NOT NULL,
  entity_id uuid NOT NULL,
  reason text,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX audit_logs_entity_time_idx
  ON audit_logs (entity_type, entity_id, created_at DESC);

COMMIT;
