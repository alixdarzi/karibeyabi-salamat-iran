ALTER TABLE public_jobs ADD COLUMN expires_at TEXT;

CREATE TABLE IF NOT EXISTS app_users (
  id TEXT PRIMARY KEY,
  mobile_e164 TEXT NOT NULL UNIQUE,
  account_status TEXT NOT NULL CHECK (account_status IN ('active', 'suspended', 'deletion_pending', 'anonymized')),
  account_roles_json TEXT NOT NULL DEFAULT '[]',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deletion_requested_at TEXT
);

CREATE TABLE IF NOT EXISTS private_files (
  id TEXT PRIMARY KEY,
  owner_user_id TEXT NOT NULL REFERENCES app_users(id) ON DELETE RESTRICT,
  purpose TEXT NOT NULL CHECK (purpose IN ('resume', 'professional_credential', 'identity_evidence', 'candidate_photo', 'application_answer', 'message_attachment', 'market_listing_image', 'market_listing_document')),
  object_key TEXT NOT NULL UNIQUE,
  original_filename TEXT NOT NULL,
  content_type TEXT NOT NULL,
  size_bytes INTEGER NOT NULL CHECK (size_bytes > 0),
  sha256 TEXT NOT NULL,
  scan_status TEXT NOT NULL CHECK (scan_status IN ('pending', 'clean', 'blocked', 'failed')),
  scanner_reference TEXT,
  created_at TEXT NOT NULL,
  deleted_at TEXT
);

CREATE TABLE IF NOT EXISTS candidate_profiles (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL UNIQUE REFERENCES app_users(id) ON DELETE CASCADE,
  display_name TEXT,
  occupation_id TEXT NOT NULL,
  specialty_ids_json TEXT NOT NULL DEFAULT '[]',
  service_line_ids_json TEXT NOT NULL DEFAULT '[]',
  education_json TEXT NOT NULL DEFAULT '[]',
  work_experience_json TEXT NOT NULL DEFAULT '[]',
  skills_json TEXT NOT NULL DEFAULT '[]',
  preferred_employment_types_json TEXT NOT NULL DEFAULT '[]',
  preferred_shifts_json TEXT NOT NULL DEFAULT '[]',
  expected_compensation_json TEXT,
  available_from TEXT,
  birth_date TEXT,
  gender TEXT CHECK (gender IS NULL OR gender IN ('woman', 'man', 'other', 'prefer_not_to_say')),
  marital_status TEXT CHECK (marital_status IS NULL OR marital_status IN ('single', 'married', 'other', 'prefer_not_to_say')),
  photo_file_id TEXT REFERENCES private_files(id) ON DELETE SET NULL,
  completion_percent INTEGER NOT NULL DEFAULT 0 CHECK (completion_percent BETWEEN 0 AND 100),
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS resume_versions (
  id TEXT PRIMARY KEY,
  candidate_profile_id TEXT NOT NULL REFERENCES candidate_profiles(id) ON DELETE CASCADE,
  file_id TEXT NOT NULL REFERENCES private_files(id) ON DELETE RESTRICT,
  original_filename TEXT NOT NULL,
  created_at TEXT NOT NULL,
  is_current INTEGER NOT NULL DEFAULT 0 CHECK (is_current IN (0, 1))
);

CREATE TABLE IF NOT EXISTS job_questions (
  id TEXT PRIMARY KEY,
  job_id TEXT NOT NULL REFERENCES public_jobs(id) ON DELETE CASCADE,
  prompt TEXT NOT NULL,
  question_type TEXT NOT NULL CHECK (question_type IN ('short_text', 'long_text', 'number', 'boolean', 'single_choice', 'multiple_choice', 'date', 'file')),
  is_required INTEGER NOT NULL DEFAULT 0 CHECK (is_required IN (0, 1)),
  position INTEGER NOT NULL CHECK (position >= 0),
  options_json TEXT,
  condition_json TEXT,
  UNIQUE (job_id, position)
);

CREATE TABLE IF NOT EXISTS applications (
  id TEXT PRIMARY KEY,
  job_id TEXT NOT NULL REFERENCES public_jobs(id) ON DELETE RESTRICT,
  candidate_user_id TEXT NOT NULL REFERENCES app_users(id) ON DELETE RESTRICT,
  resume_version_id TEXT NOT NULL REFERENCES resume_versions(id) ON DELETE RESTRICT,
  profile_snapshot_json TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('submitted', 'viewed', 'under_review', 'interview_proposed', 'interview_scheduled', 'selected', 'rejected', 'withdrawn')),
  hiring_confirmation TEXT NOT NULL CHECK (hiring_confirmation IN ('not_applicable', 'pending_candidate', 'confirmed', 'declined')),
  submitted_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  withdrawn_at TEXT,
  UNIQUE (job_id, candidate_user_id)
);

CREATE TABLE IF NOT EXISTS application_answers (
  id TEXT PRIMARY KEY,
  application_id TEXT NOT NULL REFERENCES applications(id) ON DELETE CASCADE,
  question_id TEXT NOT NULL REFERENCES job_questions(id) ON DELETE RESTRICT,
  value_json TEXT NOT NULL,
  file_id TEXT REFERENCES private_files(id) ON DELETE RESTRICT,
  UNIQUE (application_id, question_id)
);

CREATE TABLE IF NOT EXISTS application_status_events (
  id TEXT PRIMARY KEY,
  application_id TEXT NOT NULL REFERENCES applications(id) ON DELETE CASCADE,
  from_status TEXT CHECK (from_status IS NULL OR from_status IN ('submitted', 'viewed', 'under_review', 'interview_proposed', 'interview_scheduled', 'selected', 'rejected', 'withdrawn')),
  to_status TEXT NOT NULL CHECK (to_status IN ('submitted', 'viewed', 'under_review', 'interview_proposed', 'interview_scheduled', 'selected', 'rejected', 'withdrawn')),
  actor_user_id TEXT NOT NULL REFERENCES app_users(id) ON DELETE RESTRICT,
  actor_role TEXT NOT NULL CHECK (actor_role IN ('candidate', 'employer', 'system')),
  reason TEXT,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_private_files_owner_purpose_scan
ON private_files(owner_user_id, purpose, scan_status, created_at DESC)
WHERE deleted_at IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_resume_versions_current_profile
ON resume_versions(candidate_profile_id)
WHERE is_current = 1;

CREATE INDEX IF NOT EXISTS idx_resume_versions_profile_created
ON resume_versions(candidate_profile_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_applications_candidate_updated
ON applications(candidate_user_id, updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_applications_job_submitted
ON applications(job_id, submitted_at DESC);

CREATE INDEX IF NOT EXISTS idx_application_status_events_application_created
ON application_status_events(application_id, created_at);

PRAGMA optimize;
