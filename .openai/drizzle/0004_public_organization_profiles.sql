CREATE TABLE IF NOT EXISTS public_organization_profiles (
  organization_id TEXT PRIMARY KEY REFERENCES public_organizations(id) ON DELETE CASCADE,
  organization_type TEXT NOT NULL,
  introduction TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS public_organization_branches (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES public_organizations(id) ON DELETE CASCADE,
  public_name TEXT NOT NULL,
  city_name TEXT NOT NULL,
  district TEXT NOT NULL,
  is_primary INTEGER NOT NULL DEFAULT 0 CHECK (is_primary IN (0, 1)),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'hidden'))
);

CREATE INDEX IF NOT EXISTS idx_public_organization_branches_public
ON public_organization_branches(organization_id, status, is_primary DESC);

PRAGMA optimize;
