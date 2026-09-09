CREATE TABLE IF NOT EXISTS public_organizations (
  id TEXT PRIMARY KEY,
  public_name TEXT NOT NULL,
  verification_status TEXT NOT NULL CHECK (verification_status IN ('pending', 'verified', 'needs_correction', 'rejected', 'suspended')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS public_job_locations (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES public_organizations(id) ON DELETE CASCADE,
  city_id TEXT NOT NULL,
  city_name TEXT NOT NULL,
  district TEXT,
  show_approximate_location INTEGER NOT NULL DEFAULT 0 CHECK (show_approximate_location IN (0, 1)),
  public_latitude REAL,
  public_longitude REAL,
  CHECK (show_approximate_location = 1 OR (public_latitude IS NULL AND public_longitude IS NULL))
);

CREATE TABLE IF NOT EXISTS public_jobs (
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
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_public_jobs_status_published
ON public_jobs(status, published_at DESC);

CREATE INDEX IF NOT EXISTS idx_public_jobs_category_status
ON public_jobs(category, status, published_at DESC);

CREATE INDEX IF NOT EXISTS idx_public_job_locations_city
ON public_job_locations(city_id, organization_id);

PRAGMA optimize;
