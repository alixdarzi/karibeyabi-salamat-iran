import { JOB_SCHEMA_STATEMENTS } from '../../db/schema.js';
import { mapPublicJobRow, type PublicJobDatabaseRow } from '../application/public-jobs.js';
import { PUBLIC_JOB_SEEDS, type PublicJob } from '../contracts/public-jobs.js';
import { DEMO_APPLICATION_QUESTIONS } from '../contracts/application-questions.js';
import { PUBLIC_ORGANIZATION_PROFILE_SEEDS } from '../contracts/public-organizations.js';

const initializedDatabases = new WeakMap<object, Promise<void>>();

const CITY_IDS: Readonly<Record<string, string>> = {
  'تهران': 'tehran',
  'کرج': 'karaj',
  'مشهد': 'mashhad',
  'رشت': 'rasht',
  'قزوین': 'qazvin',
};

async function seedPublicJobs(database: D1Database): Promise<void> {
  const organizations = PUBLIC_JOB_SEEDS.map((job, index) => {
    const timestamp = new Date(Date.UTC(2026, 7, 26, 12 - index)).toISOString();
    return database.prepare(
      `INSERT OR IGNORE INTO public_organizations
        (id, public_name, verification_status, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?)`,
    ).bind(`org-${job.id}`, job.employer, job.verified ? 'verified' : 'pending', timestamp, timestamp);
  });

  const locations = PUBLIC_JOB_SEEDS.map((job) => database.prepare(
    `INSERT OR IGNORE INTO public_job_locations
      (id, organization_id, city_id, city_name, district, show_approximate_location, public_latitude, public_longitude)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  ).bind(
    `location-${job.id}`,
    `org-${job.id}`,
    CITY_IDS[job.city] ?? job.city,
    job.city,
    job.district,
    job.showApproximateLocation ? 1 : 0,
    job.showApproximateLocation ? job.latitude ?? null : null,
    job.showApproximateLocation ? job.longitude ?? null : null,
  ));

  const jobs = PUBLIC_JOB_SEEDS.map((job, index) => {
    const timestamp = new Date(Date.UTC(2026, 7, 26, 12 - index)).toISOString();
    const expiresAt = new Date(Date.parse(timestamp) + 30 * 24 * 60 * 60 * 1000).toISOString();
    return database.prepare(
      `INSERT OR IGNORE INTO public_jobs
        (id, organization_id, location_id, title, category, schedule_text, salary_text, available_from_text,
         description, requirements_json, status, published_at, expires_at, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).bind(
      job.id,
      `org-${job.id}`,
      `location-${job.id}`,
      job.title,
      job.category,
      job.schedule,
      job.salary,
      job.availableFrom,
      job.description,
      JSON.stringify(job.requirements),
      job.verified ? 'active_verified' : 'published_pending_review',
      timestamp,
      expiresAt,
      timestamp,
      timestamp,
    );
  });

  const profiles = PUBLIC_ORGANIZATION_PROFILE_SEEDS.map((organization) => database.prepare(
    `INSERT OR IGNORE INTO public_organization_profiles
      (organization_id, organization_type, introduction)
     VALUES (?, ?, ?)`,
  ).bind(organization.id, organization.type, organization.introduction));

  const branches = PUBLIC_ORGANIZATION_PROFILE_SEEDS.flatMap((organization) => organization.branches.map((branch) => database.prepare(
    `INSERT OR IGNORE INTO public_organization_branches
      (id, organization_id, public_name, city_name, district, is_primary, status)
     VALUES (?, ?, ?, ?, ?, ?, 'active')`,
  ).bind(branch.id, organization.id, branch.name, branch.city, branch.district, branch.primary ? 1 : 0)));

  const questions = Object.values(DEMO_APPLICATION_QUESTIONS).flatMap((items) => items.map((question) => database.prepare(
    `INSERT OR IGNORE INTO job_questions
      (id, job_id, prompt, question_type, is_required, position, options_json, condition_json)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  ).bind(
    question.id,
    question.jobId,
    question.prompt,
    question.type,
    question.required ? 1 : 0,
    question.position,
    question.options ? JSON.stringify(question.options) : null,
    question.condition ? JSON.stringify(question.condition) : null,
  )));

  await database.batch([...organizations, ...locations, ...jobs, ...profiles, ...branches, ...questions]);
}

export async function ensureJobPersistence(database: D1Database): Promise<void> {
  const key = database as unknown as object;
  const current = initializedDatabases.get(key);
  if (current) return current;
  const initialization = (async () => {
    await database.batch(JOB_SCHEMA_STATEMENTS.map((statement) => database.prepare(statement)));
    await seedPublicJobs(database);
  })();
  initializedDatabases.set(key, initialization);
  try {
    await initialization;
  } catch (error) {
    initializedDatabases.delete(key);
    throw error;
  }
}

export async function readPublicJobs(database: D1Database): Promise<PublicJob[]> {
  const result = await database.prepare(
    `SELECT
       j.id,
       j.organization_id,
       j.title,
       o.public_name AS employer_name,
       o.verification_status AS organization_verification_status,
       l.city_name,
       l.district,
       j.schedule_text,
       j.salary_text,
       j.category,
       j.status,
       l.show_approximate_location,
       l.public_latitude,
       l.public_longitude,
       j.available_from_text,
       j.description,
       j.requirements_json,
       j.published_at
     FROM public_jobs j
     JOIN public_organizations o ON o.id = j.organization_id
     JOIN public_job_locations l ON l.id = j.location_id
     WHERE j.status IN ('active_verified', 'published_pending_review')
     ORDER BY j.published_at DESC`,
  ).all<PublicJobDatabaseRow>();
  return (result.results ?? [])
    .map((row) => mapPublicJobRow(row))
    .filter((job): job is PublicJob => job !== null);
}
