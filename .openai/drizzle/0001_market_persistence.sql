CREATE TABLE IF NOT EXISTS market_listings (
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
  CHECK (show_approximate_location = 1 OR (public_latitude IS NULL AND public_longitude IS NULL))
);

CREATE TABLE IF NOT EXISTS market_equipment_details (
  listing_id TEXT PRIMARY KEY REFERENCES market_listings(id) ON DELETE CASCADE,
  brand TEXT NOT NULL,
  model TEXT NOT NULL,
  item_condition TEXT NOT NULL,
  manufacture_year INTEGER,
  service_status TEXT,
  warranty TEXT,
  documents_summary TEXT
);

CREATE TABLE IF NOT EXISTS market_space_details (
  listing_id TEXT PRIMARY KEY REFERENCES market_listings(id) ON DELETE CASCADE,
  space_type TEXT NOT NULL,
  transfer_type TEXT NOT NULL,
  area_sqm REAL NOT NULL,
  rooms INTEGER,
  claimed_use TEXT,
  has_elevator INTEGER NOT NULL DEFAULT 0 CHECK (has_elevator IN (0, 1)),
  has_parking INTEGER NOT NULL DEFAULT 0 CHECK (has_parking IN (0, 1)),
  accessible INTEGER NOT NULL DEFAULT 0 CHECK (accessible IN (0, 1))
);

CREATE TABLE IF NOT EXISTS market_private_locations (
  listing_id TEXT PRIMARY KEY REFERENCES market_listings(id) ON DELETE CASCADE,
  address_private TEXT,
  latitude_private REAL,
  longitude_private REAL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS market_private_files (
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
);

CREATE TABLE IF NOT EXISTS market_moderation_events (
  id TEXT PRIMARY KEY,
  listing_id TEXT NOT NULL REFERENCES market_listings(id) ON DELETE CASCADE,
  actor_user_id TEXT NOT NULL,
  action TEXT NOT NULL CHECK (action IN ('approve', 'request_changes', 'hide', 'reject', 'restore')),
  reason TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS public_listing_count_snapshots (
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
);

CREATE INDEX IF NOT EXISTS idx_market_listings_public
ON market_listings(status, kind, city_id, published_at DESC);

CREATE INDEX IF NOT EXISTS idx_market_listings_owner
ON market_listings(owner_user_id, updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_market_listings_moderation
ON market_listings(status, updated_at DESC)
WHERE status IN ('pending_review', 'needs_correction');

CREATE INDEX IF NOT EXISTS idx_market_private_files_listing_scan
ON market_private_files(listing_id, scan_status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_market_moderation_listing_time
ON market_moderation_events(listing_id, created_at DESC);

PRAGMA optimize;
