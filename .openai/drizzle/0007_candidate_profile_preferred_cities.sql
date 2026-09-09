ALTER TABLE candidate_profiles
ADD COLUMN preferred_city_ids_json TEXT NOT NULL DEFAULT '[]';

PRAGMA optimize;
