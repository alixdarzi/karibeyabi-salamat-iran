export type PublicListingCountSeed = {
  cityId: string;
  cityName: string;
  provinceName: string;
  latitude: number;
  longitude: number;
  jobs: number;
  equipment: number;
  spaces: number;
};

export const PUBLIC_LISTING_COUNT_SEEDS: readonly PublicListingCountSeed[] = [
  { cityId: 'tehran', cityName: 'تهران', provinceName: 'استان تهران', latitude: 35.7219, longitude: 51.3347, jobs: 132, equipment: 29, spaces: 23 },
  { cityId: 'mashhad', cityName: 'مشهد', provinceName: 'خراسان رضوی', latitude: 36.2972, longitude: 59.6067, jobs: 56, equipment: 12, spaces: 8 },
  { cityId: 'isfahan', cityName: 'اصفهان', provinceName: 'استان اصفهان', latitude: 32.6546, longitude: 51.668, jobs: 45, equipment: 10, spaces: 8 },
  { cityId: 'shiraz', cityName: 'شیراز', provinceName: 'استان فارس', latitude: 29.5918, longitude: 52.5837, jobs: 36, equipment: 8, spaces: 7 },
  { cityId: 'karaj', cityName: 'کرج', provinceName: 'استان البرز', latitude: 35.8402, longitude: 50.9391, jobs: 31, equipment: 7, spaces: 5 },
  { cityId: 'tabriz', cityName: 'تبریز', provinceName: 'آذربایجان شرقی', latitude: 38.0801, longitude: 46.2919, jobs: 28, equipment: 6, spaces: 4 },
  { cityId: 'ahvaz', cityName: 'اهواز', provinceName: 'استان خوزستان', latitude: 31.3183, longitude: 48.6706, jobs: 23, equipment: 5, spaces: 3 },
  { cityId: 'rasht', cityName: 'رشت', provinceName: 'استان گیلان', latitude: 37.2808, longitude: 49.5832, jobs: 18, equipment: 4, spaces: 3 },
  { cityId: 'qazvin', cityName: 'قزوین', provinceName: 'استان قزوین', latitude: 36.2688, longitude: 50.0041, jobs: 11, equipment: 3, spaces: 2 },
  { cityId: 'qom', cityName: 'قم', provinceName: 'استان قم', latitude: 34.6416, longitude: 50.8746, jobs: 15, equipment: 3, spaces: 2 },
  { cityId: 'kermanshah', cityName: 'کرمانشاه', provinceName: 'استان کرمانشاه', latitude: 34.3142, longitude: 47.065, jobs: 13, equipment: 3, spaces: 2 },
] as const;

export const MARKET_SCHEMA_STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS market_listings (
    id TEXT PRIMARY KEY,
    kind TEXT NOT NULL CHECK (kind IN ('equipment', 'space')),
    owner_user_id TEXT NOT NULL,
    organization_id TEXT,
    title TEXT NOT NULL,
    category TEXT NOT NULL,
    seller_type TEXT NOT NULL,
    city_id TEXT NOT NULL,
    city_name TEXT NOT NULL,
    district TEXT,
    description TEXT NOT NULL,
    price_mode TEXT NOT NULL,
    price_text TEXT,
    status TEXT NOT NULL CHECK (status IN ('draft', 'pending_review', 'active_verified', 'needs_correction', 'paused', 'expired', 'closed', 'removed')),
    show_approximate_location INTEGER NOT NULL DEFAULT 0 CHECK (show_approximate_location IN (0, 1)),
    public_latitude REAL,
    public_longitude REAL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    published_at TEXT,
    last_submission_action_id TEXT,
    last_moderation_event_id TEXT,
    CHECK (show_approximate_location = 1 OR (public_latitude IS NULL AND public_longitude IS NULL))
  )`,
  `CREATE TABLE IF NOT EXISTS market_equipment_details (
    listing_id TEXT PRIMARY KEY REFERENCES market_listings(id) ON DELETE CASCADE,
    brand TEXT NOT NULL,
    model TEXT NOT NULL,
    item_condition TEXT NOT NULL,
    manufacture_year INTEGER,
    service_status TEXT,
    warranty TEXT,
    documents_summary TEXT
  )`,
  `CREATE TABLE IF NOT EXISTS market_space_details (
    listing_id TEXT PRIMARY KEY REFERENCES market_listings(id) ON DELETE CASCADE,
    space_type TEXT NOT NULL,
    transfer_type TEXT NOT NULL,
    area_sqm REAL NOT NULL,
    rooms INTEGER,
    claimed_use TEXT,
    has_elevator INTEGER NOT NULL DEFAULT 0 CHECK (has_elevator IN (0, 1)),
    has_parking INTEGER NOT NULL DEFAULT 0 CHECK (has_parking IN (0, 1)),
    accessible INTEGER NOT NULL DEFAULT 0 CHECK (accessible IN (0, 1))
  )`,
  `CREATE TABLE IF NOT EXISTS market_private_locations (
    listing_id TEXT PRIMARY KEY REFERENCES market_listings(id) ON DELETE CASCADE,
    address_private TEXT,
    latitude_private REAL,
    longitude_private REAL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS market_private_files (
    id TEXT PRIMARY KEY,
    listing_id TEXT NOT NULL REFERENCES market_listings(id) ON DELETE CASCADE,
    owner_user_id TEXT NOT NULL,
    purpose TEXT NOT NULL CHECK (purpose IN ('market_listing_image', 'market_listing_document')),
    object_key TEXT NOT NULL UNIQUE,
    original_filename TEXT NOT NULL,
    content_type TEXT NOT NULL,
    size_bytes INTEGER NOT NULL CHECK (size_bytes > 0),
    sha256 TEXT NOT NULL,
    scan_status TEXT NOT NULL CHECK (scan_status IN ('pending', 'clean', 'blocked', 'failed')),
    created_at TEXT NOT NULL,
    deleted_at TEXT
  )`,
  `CREATE TABLE IF NOT EXISTS market_moderation_events (
    id TEXT PRIMARY KEY,
    listing_id TEXT NOT NULL REFERENCES market_listings(id) ON DELETE CASCADE,
    actor_user_id TEXT NOT NULL,
    action TEXT NOT NULL CHECK (action IN ('approve', 'request_changes', 'hide', 'reject', 'restore')),
    reason TEXT NOT NULL,
    created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS public_listing_count_snapshots (
    city_id TEXT PRIMARY KEY,
    city_name TEXT NOT NULL,
    province_name TEXT NOT NULL,
    latitude REAL NOT NULL,
    longitude REAL NOT NULL,
    jobs_count INTEGER NOT NULL DEFAULT 0 CHECK (jobs_count >= 0),
    equipment_count INTEGER NOT NULL DEFAULT 0 CHECK (equipment_count >= 0),
    spaces_count INTEGER NOT NULL DEFAULT 0 CHECK (spaces_count >= 0),
    source TEXT NOT NULL CHECK (source IN ('demo_seed', 'live')),
    updated_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_market_listings_public ON market_listings(status, kind, city_id, published_at DESC)`,
  `CREATE INDEX IF NOT EXISTS idx_market_listings_owner ON market_listings(owner_user_id, updated_at DESC)`,
  `CREATE INDEX IF NOT EXISTS idx_market_listings_moderation ON market_listings(status, updated_at DESC) WHERE status IN ('pending_review', 'needs_correction')`,
  `CREATE INDEX IF NOT EXISTS idx_market_private_files_listing_scan ON market_private_files(listing_id, scan_status, created_at DESC)`,
  `CREATE INDEX IF NOT EXISTS idx_market_moderation_listing_time ON market_moderation_events(listing_id, created_at DESC)`,
] as const;

export const MARKET_CONVERSATION_SCHEMA_STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS market_conversations (
    id TEXT PRIMARY KEY,
    listing_id TEXT NOT NULL REFERENCES market_listings(id) ON DELETE CASCADE,
    starter_user_id TEXT NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
    owner_user_id TEXT NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
    last_message_id TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    CHECK (starter_user_id <> owner_user_id),
    UNIQUE (listing_id, starter_user_id)
  )`,
  `CREATE TABLE IF NOT EXISTS market_messages (
    id TEXT PRIMARY KEY,
    conversation_id TEXT NOT NULL REFERENCES market_conversations(id) ON DELETE CASCADE,
    sender_user_id TEXT NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
    sender_role TEXT NOT NULL CHECK (sender_role IN ('owner', 'interested')),
    body TEXT NOT NULL CHECK (length(body) BETWEEN 1 AND 2000),
    created_at TEXT NOT NULL,
    read_at TEXT
  )`,
  `CREATE TABLE IF NOT EXISTS market_message_reports (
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
  )`,
  `CREATE TABLE IF NOT EXISTS market_message_report_actions (
    id TEXT PRIMARY KEY,
    report_id TEXT NOT NULL REFERENCES market_message_reports(id) ON DELETE CASCADE,
    actor_user_id TEXT NOT NULL REFERENCES app_users(id) ON DELETE RESTRICT,
    action TEXT NOT NULL CHECK (action IN ('view_message', 'close')),
    reason TEXT NOT NULL,
    created_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_market_conversations_owner_time ON market_conversations(owner_user_id, updated_at DESC)`,
  `CREATE INDEX IF NOT EXISTS idx_market_conversations_starter_time ON market_conversations(starter_user_id, updated_at DESC)`,
  `CREATE INDEX IF NOT EXISTS idx_market_messages_conversation_time ON market_messages(conversation_id, created_at, id)`,
  `CREATE UNIQUE INDEX IF NOT EXISTS uq_market_message_reports_open ON market_message_reports(reporter_user_id, message_id) WHERE status = 'open'`,
  `CREATE INDEX IF NOT EXISTS idx_market_message_reports_open_priority ON market_message_reports(status, priority, created_at, id)`,
  `CREATE INDEX IF NOT EXISTS idx_market_message_report_actions_report_time ON market_message_report_actions(report_id, created_at DESC, id DESC)`,
] as const;

export const MARKET_LISTING_REPORT_SCHEMA_STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS market_listing_reports (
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
  )`,
  `CREATE TABLE IF NOT EXISTS market_listing_report_actions (
    id TEXT PRIMARY KEY,
    report_id TEXT NOT NULL REFERENCES market_listing_reports(id) ON DELETE CASCADE,
    actor_user_id TEXT NOT NULL REFERENCES app_users(id) ON DELETE RESTRICT,
    action TEXT NOT NULL CHECK (action IN ('close', 'hide_listing')),
    reason TEXT NOT NULL CHECK (length(reason) BETWEEN 8 AND 500),
    created_at TEXT NOT NULL
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS uq_market_listing_reports_open ON market_listing_reports(reporter_user_id, listing_id) WHERE status = 'open'`,
  `CREATE INDEX IF NOT EXISTS idx_market_listing_reports_open_priority ON market_listing_reports(status, priority, created_at, id)`,
  `CREATE INDEX IF NOT EXISTS idx_market_listing_report_actions_report_time ON market_listing_report_actions(report_id, created_at DESC, id DESC)`,
] as const;

export const JOB_SCHEMA_STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS public_organizations (
    id TEXT PRIMARY KEY,
    public_name TEXT NOT NULL,
    verification_status TEXT NOT NULL CHECK (verification_status IN ('pending', 'verified', 'needs_correction', 'rejected', 'suspended')),
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS public_job_locations (
    id TEXT PRIMARY KEY,
    organization_id TEXT NOT NULL REFERENCES public_organizations(id) ON DELETE CASCADE,
    city_id TEXT NOT NULL,
    city_name TEXT NOT NULL,
    district TEXT,
    show_approximate_location INTEGER NOT NULL DEFAULT 0 CHECK (show_approximate_location IN (0, 1)),
    public_latitude REAL,
    public_longitude REAL,
    CHECK (show_approximate_location = 1 OR (public_latitude IS NULL AND public_longitude IS NULL))
  )`,
  `CREATE TABLE IF NOT EXISTS public_jobs (
    id TEXT PRIMARY KEY,
    organization_id TEXT NOT NULL REFERENCES public_organizations(id) ON DELETE CASCADE,
    location_id TEXT NOT NULL REFERENCES public_job_locations(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    category TEXT NOT NULL,
    schedule_text TEXT NOT NULL,
    salary_text TEXT NOT NULL,
    available_from_text TEXT NOT NULL,
    description TEXT NOT NULL,
    requirements_json TEXT NOT NULL DEFAULT '[]',
    status TEXT NOT NULL CHECK (status IN ('draft', 'published_pending_review', 'active_verified', 'paused', 'expired', 'closed', 'removed')),
    published_at TEXT,
    expires_at TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS job_questions (
    id TEXT PRIMARY KEY,
    job_id TEXT NOT NULL REFERENCES public_jobs(id) ON DELETE CASCADE,
    prompt TEXT NOT NULL,
    question_type TEXT NOT NULL CHECK (question_type IN ('short_text', 'long_text', 'number', 'boolean', 'single_choice', 'multiple_choice', 'date', 'file')),
    is_required INTEGER NOT NULL DEFAULT 0 CHECK (is_required IN (0, 1)),
    position INTEGER NOT NULL CHECK (position >= 0),
    options_json TEXT,
    condition_json TEXT,
    UNIQUE (job_id, position)
  )`,
  `CREATE INDEX IF NOT EXISTS idx_public_jobs_status_published ON public_jobs(status, published_at DESC)`,
  `CREATE INDEX IF NOT EXISTS idx_public_jobs_category_status ON public_jobs(category, status, published_at DESC)`,
  `CREATE INDEX IF NOT EXISTS idx_public_job_locations_city ON public_job_locations(city_id, organization_id)`,
  `CREATE TABLE IF NOT EXISTS public_organization_profiles (
    organization_id TEXT PRIMARY KEY REFERENCES public_organizations(id) ON DELETE CASCADE,
    organization_type TEXT NOT NULL,
    introduction TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS public_organization_branches (
    id TEXT PRIMARY KEY,
    organization_id TEXT NOT NULL REFERENCES public_organizations(id) ON DELETE CASCADE,
    public_name TEXT NOT NULL,
    city_name TEXT NOT NULL,
    district TEXT NOT NULL,
    is_primary INTEGER NOT NULL DEFAULT 0 CHECK (is_primary IN (0, 1)),
    status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'hidden'))
  )`,
  `CREATE INDEX IF NOT EXISTS idx_public_organization_branches_public ON public_organization_branches(organization_id, status, is_primary DESC)`,
] as const;

export const APPLICATION_SCHEMA_STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS app_users (
    id TEXT PRIMARY KEY,
    mobile_e164 TEXT NOT NULL UNIQUE,
    account_status TEXT NOT NULL CHECK (account_status IN ('active', 'suspended', 'deletion_pending', 'anonymized')),
    account_roles_json TEXT NOT NULL DEFAULT '[]',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    deletion_requested_at TEXT
  )`,
  `CREATE TABLE IF NOT EXISTS app_sessions (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
    token_hash TEXT NOT NULL UNIQUE,
    created_at TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    revoked_at TEXT,
    last_seen_at TEXT,
    CHECK (expires_at > created_at)
  )`,
  `CREATE TABLE IF NOT EXISTS app_organization_memberships (
    id TEXT PRIMARY KEY,
    organization_id TEXT NOT NULL REFERENCES public_organizations(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
    member_role TEXT NOT NULL CHECK (member_role IN ('owner', 'recruiter')),
    member_status TEXT NOT NULL CHECK (member_status IN ('invited', 'active', 'revoked')),
    invited_at TEXT NOT NULL,
    joined_at TEXT,
    revoked_at TEXT,
    UNIQUE (organization_id, user_id)
  )`,
  `CREATE TABLE IF NOT EXISTS app_staff_assignments (
    user_id TEXT NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
    staff_role TEXT NOT NULL CHECK (staff_role IN ('admin', 'moderator', 'support')),
    granted_at TEXT NOT NULL,
    revoked_at TEXT,
    PRIMARY KEY (user_id, staff_role)
  )`,
  `CREATE TABLE IF NOT EXISTS private_files (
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
  )`,
  `CREATE TABLE IF NOT EXISTS private_upload_tickets (
    id TEXT PRIMARY KEY,
    file_id TEXT NOT NULL UNIQUE REFERENCES private_files(id) ON DELETE CASCADE,
    owner_user_id TEXT NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
    token_hash TEXT NOT NULL UNIQUE,
    created_at TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    consumed_at TEXT,
    CHECK (expires_at > created_at)
  )`,
  `CREATE TABLE IF NOT EXISTS candidate_profiles (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL UNIQUE REFERENCES app_users(id) ON DELETE CASCADE,
    display_name TEXT,
    occupation_id TEXT NOT NULL,
    specialty_ids_json TEXT NOT NULL DEFAULT '[]',
    service_line_ids_json TEXT NOT NULL DEFAULT '[]',
    preferred_city_ids_json TEXT NOT NULL DEFAULT '[]',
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
  )`,
  `CREATE TABLE IF NOT EXISTS resume_versions (
    id TEXT PRIMARY KEY,
    candidate_profile_id TEXT NOT NULL REFERENCES candidate_profiles(id) ON DELETE CASCADE,
    file_id TEXT NOT NULL REFERENCES private_files(id) ON DELETE RESTRICT,
    original_filename TEXT NOT NULL,
    created_at TEXT NOT NULL,
    is_current INTEGER NOT NULL DEFAULT 0 CHECK (is_current IN (0, 1))
  )`,
  `CREATE TABLE IF NOT EXISTS job_questions (
    id TEXT PRIMARY KEY,
    job_id TEXT NOT NULL REFERENCES public_jobs(id) ON DELETE CASCADE,
    prompt TEXT NOT NULL,
    question_type TEXT NOT NULL CHECK (question_type IN ('short_text', 'long_text', 'number', 'boolean', 'single_choice', 'multiple_choice', 'date', 'file')),
    is_required INTEGER NOT NULL DEFAULT 0 CHECK (is_required IN (0, 1)),
    position INTEGER NOT NULL CHECK (position >= 0),
    options_json TEXT,
    condition_json TEXT,
    UNIQUE (job_id, position)
  )`,
  `CREATE TABLE IF NOT EXISTS applications (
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
  )`,
  `CREATE TABLE IF NOT EXISTS application_answers (
    id TEXT PRIMARY KEY,
    application_id TEXT NOT NULL REFERENCES applications(id) ON DELETE CASCADE,
    question_id TEXT NOT NULL REFERENCES job_questions(id) ON DELETE RESTRICT,
    value_json TEXT NOT NULL,
    file_id TEXT REFERENCES private_files(id) ON DELETE RESTRICT,
    UNIQUE (application_id, question_id)
  )`,
  `CREATE TABLE IF NOT EXISTS application_status_events (
    id TEXT PRIMARY KEY,
    application_id TEXT NOT NULL REFERENCES applications(id) ON DELETE CASCADE,
    from_status TEXT CHECK (from_status IS NULL OR from_status IN ('submitted', 'viewed', 'under_review', 'interview_proposed', 'interview_scheduled', 'selected', 'rejected', 'withdrawn')),
    to_status TEXT NOT NULL CHECK (to_status IN ('submitted', 'viewed', 'under_review', 'interview_proposed', 'interview_scheduled', 'selected', 'rejected', 'withdrawn')),
    actor_user_id TEXT NOT NULL REFERENCES app_users(id) ON DELETE RESTRICT,
    actor_role TEXT NOT NULL CHECK (actor_role IN ('candidate', 'employer', 'system')),
    reason TEXT,
    created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS application_conversations (
    id TEXT PRIMARY KEY,
    application_id TEXT NOT NULL UNIQUE REFERENCES applications(id) ON DELETE CASCADE,
    organization_id TEXT NOT NULL REFERENCES public_organizations(id) ON DELETE RESTRICT,
    candidate_user_id TEXT NOT NULL REFERENCES app_users(id) ON DELETE RESTRICT,
    created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS application_messages (
    id TEXT PRIMARY KEY,
    conversation_id TEXT NOT NULL REFERENCES application_conversations(id) ON DELETE CASCADE,
    sender_user_id TEXT NOT NULL REFERENCES app_users(id) ON DELETE RESTRICT,
    sender_role TEXT NOT NULL CHECK (sender_role IN ('candidate', 'employer')),
    body TEXT NOT NULL CHECK (length(body) BETWEEN 1 AND 2000),
    created_at TEXT NOT NULL,
    read_at TEXT
  )`,
  `CREATE TABLE IF NOT EXISTS application_employer_notes (
    id TEXT PRIMARY KEY,
    application_id TEXT NOT NULL REFERENCES applications(id) ON DELETE CASCADE,
    organization_id TEXT NOT NULL REFERENCES public_organizations(id) ON DELETE RESTRICT,
    author_user_id TEXT NOT NULL REFERENCES app_users(id) ON DELETE RESTRICT,
    body TEXT NOT NULL CHECK (length(body) BETWEEN 1 AND 2000),
    created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS interview_proposals (
    id TEXT PRIMARY KEY,
    application_id TEXT NOT NULL REFERENCES applications(id) ON DELETE CASCADE,
    proposed_by_user_id TEXT NOT NULL REFERENCES app_users(id) ON DELETE RESTRICT,
    method TEXT NOT NULL CHECK (method IN ('in_person', 'phone', 'video')),
    location_label TEXT,
    selected_option_id TEXT,
    status TEXT NOT NULL CHECK (status IN ('proposed', 'scheduled', 'declined', 'cancelled')),
    created_at TEXT NOT NULL,
    responded_at TEXT
  )`,
  `CREATE TABLE IF NOT EXISTS interview_options (
    id TEXT PRIMARY KEY,
    proposal_id TEXT NOT NULL REFERENCES interview_proposals(id) ON DELETE CASCADE,
    starts_at TEXT NOT NULL,
    ends_at TEXT NOT NULL,
    CHECK (ends_at > starts_at)
  )`,
  `CREATE TABLE IF NOT EXISTS notifications (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
    notification_type TEXT NOT NULL CHECK (notification_type IN ('message_received', 'interview_proposed', 'interview_scheduled', 'interview_declined')),
    title TEXT NOT NULL,
    body TEXT NOT NULL,
    entity_type TEXT NOT NULL CHECK (entity_type = 'application'),
    entity_id TEXT NOT NULL REFERENCES applications(id) ON DELETE CASCADE,
    read_at TEXT,
    created_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_private_files_owner_purpose_scan ON private_files(owner_user_id, purpose, scan_status, created_at DESC) WHERE deleted_at IS NULL`,
  `CREATE INDEX IF NOT EXISTS idx_private_upload_tickets_owner_active ON private_upload_tickets(owner_user_id, expires_at) WHERE consumed_at IS NULL`,
  `CREATE INDEX IF NOT EXISTS idx_app_sessions_token_active ON app_sessions(token_hash, expires_at) WHERE revoked_at IS NULL`,
  `CREATE INDEX IF NOT EXISTS idx_app_organization_memberships_user_active ON app_organization_memberships(user_id, organization_id) WHERE member_status = 'active'`,
  `CREATE INDEX IF NOT EXISTS idx_app_staff_assignments_user_active ON app_staff_assignments(user_id, staff_role) WHERE revoked_at IS NULL`,
  `CREATE UNIQUE INDEX IF NOT EXISTS uq_resume_versions_current_profile ON resume_versions(candidate_profile_id) WHERE is_current = 1`,
  `CREATE INDEX IF NOT EXISTS idx_resume_versions_profile_created ON resume_versions(candidate_profile_id, created_at DESC)`,
  `CREATE INDEX IF NOT EXISTS idx_applications_candidate_updated ON applications(candidate_user_id, updated_at DESC)`,
  `CREATE INDEX IF NOT EXISTS idx_applications_job_submitted ON applications(job_id, submitted_at DESC)`,
  `CREATE INDEX IF NOT EXISTS idx_application_status_events_application_created ON application_status_events(application_id, created_at)`,
  `CREATE INDEX IF NOT EXISTS idx_application_messages_conversation_created ON application_messages(conversation_id, created_at, id)`,
  `CREATE INDEX IF NOT EXISTS idx_application_messages_sender_created ON application_messages(sender_user_id, created_at DESC)`,
  `CREATE INDEX IF NOT EXISTS idx_application_employer_notes_application_created ON application_employer_notes(application_id, created_at DESC)`,
  `CREATE INDEX IF NOT EXISTS idx_interview_proposals_application_created ON interview_proposals(application_id, created_at DESC)`,
  `CREATE INDEX IF NOT EXISTS idx_interview_options_proposal_start ON interview_options(proposal_id, starts_at)`,
  `CREATE INDEX IF NOT EXISTS idx_notifications_user_unread_created ON notifications(user_id, read_at, created_at DESC)`,
] as const;

export const EMPLOYER_WORKSPACE_SCHEMA_STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS organization_branch_private (
    branch_id TEXT PRIMARY KEY REFERENCES public_organization_branches(id) ON DELETE CASCADE,
    organization_id TEXT NOT NULL REFERENCES public_organizations(id) ON DELETE CASCADE,
    city_id TEXT NOT NULL,
    address_private TEXT,
    latitude_private REAL,
    longitude_private REAL,
    updated_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS employer_job_details (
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
  )`,
  `CREATE TABLE IF NOT EXISTS organization_entitlements (
    id TEXT PRIMARY KEY,
    organization_id TEXT NOT NULL REFERENCES public_organizations(id) ON DELETE CASCADE,
    entitlement_type TEXT NOT NULL CHECK (entitlement_type IN ('active_job_slot', 'job_extension', 'featured_job')),
    quantity INTEGER NOT NULL CHECK (quantity > 0),
    starts_at TEXT NOT NULL,
    ends_at TEXT,
    granted_by_staff_user_id TEXT REFERENCES app_users(id) ON DELETE SET NULL,
    created_at TEXT NOT NULL,
    CHECK (ends_at IS NULL OR ends_at > starts_at)
  )`,
  `CREATE TABLE IF NOT EXISTS organization_entitlement_revocations (
    entitlement_id TEXT PRIMARY KEY REFERENCES organization_entitlements(id) ON DELETE CASCADE,
    revoked_by_staff_user_id TEXT NOT NULL REFERENCES app_users(id) ON DELETE RESTRICT,
    reason TEXT NOT NULL CHECK (length(reason) BETWEEN 8 AND 500),
    revoked_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_organization_branch_private_organization ON organization_branch_private(organization_id, branch_id)`,
  `CREATE INDEX IF NOT EXISTS idx_employer_job_details_branch ON employer_job_details(branch_id, updated_at DESC)`,
  `CREATE INDEX IF NOT EXISTS idx_organization_entitlements_active ON organization_entitlements(organization_id, entitlement_type, starts_at, ends_at)`,
  `CREATE INDEX IF NOT EXISTS idx_entitlement_revocations_time ON organization_entitlement_revocations(revoked_at DESC)`,
  `CREATE UNIQUE INDEX IF NOT EXISTS uq_app_organization_owner_user ON app_organization_memberships(user_id)
   WHERE member_role = 'owner' AND member_status IN ('invited', 'active')`,
] as const;

export const ADMIN_OPERATIONS_SCHEMA_STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS admin_job_moderation (
    job_id TEXT PRIMARY KEY REFERENCES public_jobs(id) ON DELETE CASCADE,
    moderation_status TEXT NOT NULL CHECK (moderation_status IN ('approved', 'needs_changes', 'hidden', 'rejected')),
    reason TEXT NOT NULL CHECK (length(reason) BETWEEN 8 AND 500),
    moderated_by_staff_user_id TEXT NOT NULL REFERENCES app_users(id) ON DELETE RESTRICT,
    moderated_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS organization_entitlement_revocations (
    entitlement_id TEXT PRIMARY KEY REFERENCES organization_entitlements(id) ON DELETE CASCADE,
    revoked_by_staff_user_id TEXT NOT NULL REFERENCES app_users(id) ON DELETE RESTRICT,
    reason TEXT NOT NULL CHECK (length(reason) BETWEEN 8 AND 500),
    revoked_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS admin_audit_logs (
    id TEXT PRIMARY KEY,
    actor_user_id TEXT NOT NULL REFERENCES app_users(id) ON DELETE RESTRICT,
    action TEXT NOT NULL,
    entity_type TEXT NOT NULL CHECK (entity_type IN ('job', 'organization', 'entitlement')),
    entity_id TEXT NOT NULL,
    entity_label TEXT NOT NULL,
    reason TEXT NOT NULL CHECK (length(reason) BETWEEN 8 AND 500),
    metadata_json TEXT NOT NULL DEFAULT '{}',
    occurred_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_admin_job_moderation_status_time ON admin_job_moderation(moderation_status, moderated_at DESC)`,
  `CREATE INDEX IF NOT EXISTS idx_entitlement_revocations_time ON organization_entitlement_revocations(revoked_at DESC)`,
  `CREATE INDEX IF NOT EXISTS idx_admin_audit_logs_time ON admin_audit_logs(occurred_at DESC, id DESC)`,
  `CREATE INDEX IF NOT EXISTS idx_admin_audit_logs_entity ON admin_audit_logs(entity_type, entity_id, occurred_at DESC)`,
] as const;

export const ABUSE_REPORT_SCHEMA_STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS abuse_reports (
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
  )`,
  `CREATE TABLE IF NOT EXISTS abuse_report_actions (
    id TEXT PRIMARY KEY,
    report_id TEXT NOT NULL REFERENCES abuse_reports(id) ON DELETE CASCADE,
    actor_user_id TEXT NOT NULL REFERENCES app_users(id) ON DELETE RESTRICT,
    action TEXT NOT NULL CHECK (action IN ('view_message', 'close', 'hide_job', 'suspend_organization')),
    reason TEXT NOT NULL CHECK (length(reason) BETWEEN 8 AND 500),
    occurred_at TEXT NOT NULL
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS uq_abuse_reports_reporter_open_target
   ON abuse_reports(reporter_user_id, target_type, target_id) WHERE status = 'open'`,
  `CREATE INDEX IF NOT EXISTS idx_abuse_reports_open_priority_time
   ON abuse_reports(status, priority, created_at, id)`,
  `CREATE INDEX IF NOT EXISTS idx_abuse_reports_organization_time
   ON abuse_reports(organization_id, created_at DESC)`,
  `CREATE INDEX IF NOT EXISTS idx_abuse_report_actions_report_time
   ON abuse_report_actions(report_id, occurred_at DESC, id DESC)`,
] as const;

export const PRIVATE_DOWNLOAD_AND_CREDENTIAL_SCHEMA_STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS candidate_credentials (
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
  )`,
  `CREATE TABLE IF NOT EXISTS credential_review_actions (
    id TEXT PRIMARY KEY,
    credential_id TEXT NOT NULL REFERENCES candidate_credentials(id) ON DELETE CASCADE,
    actor_user_id TEXT NOT NULL REFERENCES app_users(id) ON DELETE RESTRICT,
    action TEXT NOT NULL CHECK (action IN ('approve', 'request_changes', 'reject')),
    reason TEXT NOT NULL CHECK (length(reason) BETWEEN 8 AND 500),
    occurred_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS private_download_tickets (
    id TEXT PRIMARY KEY,
    file_id TEXT NOT NULL REFERENCES private_files(id) ON DELETE CASCADE,
    viewer_user_id TEXT NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
    token_hash TEXT NOT NULL UNIQUE,
    resource_type TEXT NOT NULL CHECK (resource_type IN ('owned_resume', 'application_resume', 'credential_evidence', 'market_listing_file')),
    resource_id TEXT NOT NULL,
    created_at TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    consumed_at TEXT,
    creation_access_event_id TEXT NOT NULL,
    consumption_access_event_id TEXT,
    CHECK (expires_at > created_at)
  )`,
  `CREATE TABLE IF NOT EXISTS private_file_access_events (
    id TEXT PRIMARY KEY,
    file_id TEXT NOT NULL REFERENCES private_files(id) ON DELETE RESTRICT,
    viewer_user_id TEXT NOT NULL REFERENCES app_users(id) ON DELETE RESTRICT,
    action TEXT NOT NULL CHECK (action IN ('download_ticket_created', 'download_completed')),
    resource_type TEXT NOT NULL CHECK (resource_type IN ('owned_resume', 'application_resume', 'credential_evidence', 'market_listing_file')),
    resource_id TEXT NOT NULL,
    occurred_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_candidate_credentials_profile_time
   ON candidate_credentials(candidate_profile_id, submitted_at DESC, id DESC)`,
  `CREATE INDEX IF NOT EXISTS idx_candidate_credentials_review_queue
   ON candidate_credentials(review_status, submitted_at, id)`,
  `CREATE INDEX IF NOT EXISTS idx_credential_review_actions_credential_time
   ON credential_review_actions(credential_id, occurred_at DESC, id DESC)`,
  `CREATE INDEX IF NOT EXISTS idx_private_download_tickets_viewer_active
   ON private_download_tickets(viewer_user_id, expires_at) WHERE consumed_at IS NULL`,
  `CREATE INDEX IF NOT EXISTS idx_private_file_access_events_file_time
   ON private_file_access_events(file_id, occurred_at DESC, id DESC)`,
  `CREATE INDEX IF NOT EXISTS idx_private_file_access_events_viewer_time
   ON private_file_access_events(viewer_user_id, occurred_at DESC, id DESC)`,
] as const;
