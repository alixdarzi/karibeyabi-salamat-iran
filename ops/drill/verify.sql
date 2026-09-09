PRAGMA foreign_key_check;

SELECT 'drill_users' AS check_name, COUNT(*) AS actual, 2 AS expected
FROM app_users WHERE id LIKE 'drill-%';

SELECT 'drill_organizations' AS check_name, COUNT(*) AS actual, 1 AS expected
FROM public_organizations WHERE id LIKE 'drill-%';

SELECT 'drill_branches' AS check_name, COUNT(*) AS actual, 1 AS expected
FROM public_organization_branches WHERE id LIKE 'drill-%';

SELECT 'drill_jobs' AS check_name, COUNT(*) AS actual, 1 AS expected
FROM public_jobs WHERE id LIKE 'drill-%';

SELECT 'drill_profiles' AS check_name, COUNT(*) AS actual, 1 AS expected
FROM candidate_profiles WHERE id LIKE 'drill-%';

SELECT 'drill_applications' AS check_name, COUNT(*) AS actual, 1 AS expected
FROM applications WHERE id LIKE 'drill-%';

SELECT 'drill_status_events' AS check_name, COUNT(*) AS actual, 2 AS expected
FROM application_status_events WHERE id LIKE 'drill-%';

SELECT 'drill_private_file_metadata' AS check_name, COUNT(*) AS actual, 2 AS expected
FROM private_files WHERE id LIKE 'drill-%';

SELECT name, type
FROM sqlite_schema
WHERE name IN ('idx_applications_job_submitted', 'idx_private_files_owner_purpose_scan')
ORDER BY name;
