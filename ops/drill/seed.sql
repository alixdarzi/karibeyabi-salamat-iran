PRAGMA foreign_keys = ON;

INSERT OR IGNORE INTO app_users
  (id, mobile_e164, account_status, account_roles_json, created_at, updated_at)
VALUES
  ('drill-user-candidate', '+980000000001', 'active', '["candidate"]', '2026-09-09T08:00:00.000Z', '2026-09-09T08:00:00.000Z'),
  ('drill-user-employer', '+980000000002', 'active', '["employer"]', '2026-09-09T08:00:00.000Z', '2026-09-09T08:00:00.000Z');

INSERT OR IGNORE INTO public_organizations
  (id, public_name, verification_status, created_at, updated_at)
VALUES
  ('drill-org-1', 'مرکز درمانی ساختگی تمرین', 'verified', '2026-09-09T08:00:00.000Z', '2026-09-09T08:00:00.000Z');

INSERT OR IGNORE INTO app_organization_memberships
  (id, organization_id, user_id, member_role, member_status, invited_at, joined_at)
VALUES
  ('drill-membership-owner', 'drill-org-1', 'drill-user-employer', 'owner', 'active', '2026-09-09T08:01:00.000Z', '2026-09-09T08:02:00.000Z');

INSERT OR IGNORE INTO public_organization_branches
  (id, organization_id, public_name, city_name, district, is_primary, status)
VALUES
  ('drill-branch-1', 'drill-org-1', 'شعبه ساختگی تمرین', 'تهران', 'محدوده ساختگی', 1, 'active');

INSERT OR IGNORE INTO organization_branch_private
  (branch_id, organization_id, city_id, address_private, latitude_private, longitude_private, updated_at)
VALUES
  ('drill-branch-1', 'drill-org-1', 'tehran', 'نشانی کاملاً ساختگی تمرین', NULL, NULL, '2026-09-09T08:02:00.000Z');

INSERT OR IGNORE INTO public_job_locations
  (id, organization_id, city_id, city_name, district, show_approximate_location, public_latitude, public_longitude)
VALUES
  ('drill-location-1', 'drill-org-1', 'tehran', 'تهران', NULL, 0, NULL, NULL);

INSERT OR IGNORE INTO public_jobs
  (id, organization_id, location_id, title, category, schedule_text, salary_text, available_from_text,
   description, requirements_json, status, published_at, created_at, updated_at, expires_at)
VALUES
  ('drill-job-1', 'drill-org-1', 'drill-location-1', 'پرستار بخش ساختگی', 'پرستاری', 'شیفت روز',
   'صرفاً داده تمرین', 'آماده همکاری ساختگی', 'این آگهی فقط برای تمرین بازیابی است و فرصت واقعی نیست.',
   '["مدرک ساختگی","سابقه ساختگی"]', 'active_verified', '2026-09-09T08:03:00.000Z',
   '2026-09-09T08:03:00.000Z', '2026-09-09T08:03:00.000Z', '2027-09-09T08:03:00.000Z');

INSERT OR IGNORE INTO private_files
  (id, owner_user_id, purpose, object_key, original_filename, content_type, size_bytes, sha256,
   scan_status, scanner_reference, created_at)
VALUES
  ('drill-file-resume', 'drill-user-candidate', 'resume', 'drill/fixtures/synthetic-resume.pdf',
   'synthetic-resume.pdf', 'application/pdf', 2015,
   '6c15c7d15d38f58c8cf4a54f69661f47acae90139c1a6ec2aa5b2f7b55461aec',
   'clean', 'local-synthetic-fixture', '2026-09-09T08:04:00.000Z'),
  ('drill-file-credential', 'drill-user-candidate', 'professional_credential',
   'drill/fixtures/synthetic-credential.jpg', 'synthetic-credential.jpg', 'image/jpeg', 17465,
   '004fe0e14c56d0dad1e716ca3b6ef42db57769f56ee12e658b3ab926f2c89e93',
   'clean', 'local-synthetic-fixture', '2026-09-09T08:04:00.000Z');

INSERT OR IGNORE INTO candidate_profiles
  (id, user_id, display_name, occupation_id, specialty_ids_json, service_line_ids_json, education_json,
   work_experience_json, skills_json, preferred_employment_types_json, preferred_shifts_json,
   expected_compensation_json, available_from, completion_percent, updated_at, preferred_city_ids_json)
VALUES
  ('drill-profile-1', 'drill-user-candidate', 'کارجوی ساختگی تمرین', 'nurse', '[]', '["icu"]',
   '[{"degree":"bachelor","synthetic":true}]', '[{"years":4,"synthetic":true}]',
   '["مهارت ساختگی"]', '["full_time"]', '["day"]', '{"mode":"synthetic"}', '2026-09-10', 100,
   '2026-09-09T08:05:00.000Z', '["tehran"]');

INSERT OR IGNORE INTO resume_versions
  (id, candidate_profile_id, file_id, original_filename, created_at, is_current)
VALUES
  ('drill-resume-version-1', 'drill-profile-1', 'drill-file-resume', 'synthetic-resume.pdf',
   '2026-09-09T08:05:00.000Z', 1);

INSERT OR IGNORE INTO job_questions
  (id, job_id, prompt, question_type, is_required, position, options_json, condition_json)
VALUES
  ('drill-question-1', 'drill-job-1', 'این پاسخ ساختگی است؟', 'boolean', 1, 0, NULL, NULL);

INSERT OR IGNORE INTO applications
  (id, job_id, candidate_user_id, resume_version_id, profile_snapshot_json, status, hiring_confirmation,
   submitted_at, updated_at)
VALUES
  ('drill-application-1', 'drill-job-1', 'drill-user-candidate', 'drill-resume-version-1',
   '{"displayName":"کارجوی ساختگی تمرین","occupation":"nurse","synthetic":true}',
   'under_review', 'not_applicable', '2026-09-09T08:06:00.000Z', '2026-09-09T08:07:00.000Z');

INSERT OR IGNORE INTO application_answers
  (id, application_id, question_id, value_json)
VALUES
  ('drill-answer-1', 'drill-application-1', 'drill-question-1', 'true');

INSERT OR IGNORE INTO application_status_events
  (id, application_id, from_status, to_status, actor_user_id, actor_role, reason, created_at)
VALUES
  ('drill-status-1', 'drill-application-1', NULL, 'submitted', 'drill-user-candidate', 'candidate',
   'ثبت ساختگی برای تمرین بازیابی', '2026-09-09T08:06:00.000Z'),
  ('drill-status-2', 'drill-application-1', 'submitted', 'under_review', 'drill-user-employer', 'employer',
   'تغییر وضعیت ساختگی برای تمرین بازیابی', '2026-09-09T08:07:00.000Z');

INSERT OR IGNORE INTO candidate_credentials
  (id, candidate_profile_id, credential_type, label, license_number, evidence_file_id, review_status,
   submitted_at, updated_at)
VALUES
  ('drill-credential-1', 'drill-profile-1', 'professional_license', 'مدرک کاملاً ساختگی تمرین', NULL,
   'drill-file-credential', 'pending', '2026-09-09T08:08:00.000Z', '2026-09-09T08:08:00.000Z');

PRAGMA optimize;
