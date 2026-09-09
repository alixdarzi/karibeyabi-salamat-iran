import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import test from 'node:test';
import { JOB_SCHEMA_STATEMENTS } from '../db/schema.js';
import { OperationalError } from '../lib/application/errors.js';
import type { PersistedNotification } from '../lib/application/application-engagement-service.js';
import type { Application, ApplicationAnswer, StatusEvent } from '../lib/domain/model.js';
import { D1ApplicationStore, ensureApplicationPersistence } from '../lib/infrastructure/d1-application-store.js';
import { D1ApplicationEngagementStore } from '../lib/infrastructure/d1-application-engagement-store.js';

class SqlitePreparedStatement {
  constructor(
    private readonly sqlite: DatabaseSync,
    private readonly sql: string,
    private readonly values: SQLInputValue[] = [],
  ) {}

  bind(...values: SQLInputValue[]): SqlitePreparedStatement {
    return new SqlitePreparedStatement(this.sqlite, this.sql, values);
  }

  async first<T>(): Promise<T | null> {
    return (this.sqlite.prepare(this.sql).get(...this.values) as T | undefined) ?? null;
  }

  async all<T>(): Promise<{ results: T[]; success: true; meta: { changes: number } }> {
    return { results: this.sqlite.prepare(this.sql).all(...this.values) as T[], success: true, meta: { changes: 0 } };
  }

  async run(): Promise<{ results: never[]; success: true; meta: { changes: number } }> {
    const result = this.sqlite.prepare(this.sql).run(...this.values);
    return { results: [], success: true, meta: { changes: Number(result.changes) } };
  }

  execute(): number {
    return Number(this.sqlite.prepare(this.sql).run(...this.values).changes);
  }
}

function createAdapter(sqlite: DatabaseSync): D1Database {
  const adapter = {
    prepare: (sql: string) => new SqlitePreparedStatement(sqlite, sql),
    batch: async (statements: SqlitePreparedStatement[]) => {
      sqlite.exec('BEGIN IMMEDIATE');
      try {
        const results = statements.map((statement) => ({
          results: [],
          success: true,
          meta: { changes: statement.execute() },
        }));
        sqlite.exec('COMMIT');
        return results;
      } catch (error) {
        sqlite.exec('ROLLBACK');
        throw error;
      }
    },
  };
  return adapter as unknown as D1Database;
}

function createDatabase(): { sqlite: DatabaseSync; database: D1Database; store: D1ApplicationStore } {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec('PRAGMA foreign_keys = ON');
  sqlite.exec(JOB_SCHEMA_STATEMENTS.join(';\n'));
  const database = createAdapter(sqlite);
  const store = new D1ApplicationStore(database);
  return { sqlite, database, store };
}

function seedApplicationFixtures(sqlite: DatabaseSync): void {
  const now = '2026-08-27T09:00:00.000Z';
  sqlite.prepare(
    `INSERT INTO public_organizations (id, public_name, verification_status, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?)`,
  ).run('org-1', 'مرکز نمونه', 'verified', now, now);
  sqlite.prepare(
    `INSERT INTO public_job_locations
      (id, organization_id, city_id, city_name, district, show_approximate_location)
     VALUES (?, ?, ?, ?, ?, ?)`,
  ).run('location-1', 'org-1', 'tehran', 'تهران', 'ونک', 0);
  const insertJob = sqlite.prepare(
    `INSERT INTO public_jobs
      (id, organization_id, location_id, title, category, schedule_text, salary_text, available_from_text,
       description, requirements_json, status, published_at, expires_at, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  insertJob.run('job-1', 'org-1', 'location-1', 'پرستار ICU', 'پرستاری', 'تمام‌وقت', 'توافقی', 'فوری', 'شرح', '[]', 'active_verified', now, '2026-09-27T09:00:00.000Z', now, now);
  insertJob.run('job-2', 'org-1', 'location-1', 'پرستار اورژانس', 'پرستاری', 'تمام‌وقت', 'توافقی', 'فوری', 'شرح', '[]', 'active_verified', now, '2026-09-27T09:00:00.000Z', now, now);
  sqlite.prepare(
    `INSERT INTO app_users
      (id, mobile_e164, account_status, account_roles_json, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?)`,
  ).run('user-1', '+989121234567', 'active', '["candidate"]', now, now);
  sqlite.prepare(
    `INSERT INTO app_users
      (id, mobile_e164, account_status, account_roles_json, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?)`,
  ).run('employer-1', '+989121234568', 'active', '["employer"]', now, now);
  sqlite.prepare(
    `INSERT INTO app_organization_memberships
      (id, organization_id, user_id, member_role, member_status, invited_at, joined_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  ).run('membership-1', 'org-1', 'employer-1', 'owner', 'active', now, now);
  sqlite.prepare(
    `INSERT INTO private_files
      (id, owner_user_id, purpose, object_key, original_filename, content_type, size_bytes, sha256, scan_status, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run('file-resume', 'user-1', 'resume', 'resumes/user-1/resume.pdf', 'resume.pdf', 'application/pdf', 1024, 'a'.repeat(64), 'clean', now);
  sqlite.prepare(
    `INSERT INTO candidate_profiles
      (id, user_id, display_name, occupation_id, specialty_ids_json, service_line_ids_json, education_json,
       work_experience_json, skills_json, preferred_employment_types_json, preferred_shifts_json,
       expected_compensation_json, completion_percent, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    'profile-1', 'user-1', 'کارجوی نمونه', 'nurse', '["icu"]', '["critical-care"]',
    '[{"id":"edu-1","degree":"کارشناسی","field":"پرستاری"}]', '[]', '["ICU"]', '["full_time"]',
    '["rotating"]', '{"basis":"negotiable"}', 90, now,
  );
  sqlite.prepare(
    `INSERT INTO resume_versions (id, candidate_profile_id, file_id, original_filename, created_at, is_current)
     VALUES (?, ?, ?, ?, ?, ?)`,
  ).run('resume-1', 'profile-1', 'file-resume', 'resume.pdf', now, 1);
  sqlite.prepare(
    `INSERT INTO job_questions
      (id, job_id, prompt, question_type, is_required, position, options_json)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  ).run('question-1', 'job-1', 'چند سال سابقه دارید؟', 'number', 1, 0, null);
}

function sampleSubmission(applicationId = 'application-1', jobId = 'job-1'): {
  application: Application;
  answers: ApplicationAnswer[];
  initialStatusEvent: StatusEvent;
} {
  const now = '2026-08-27T10:00:00.000Z';
  return {
    application: {
      id: applicationId,
      jobId,
      candidateUserId: 'user-1',
      resumeVersionId: 'resume-1',
      profileSnapshot: {
        displayName: 'کارجوی نمونه',
        mobileE164: '+989121234567',
        occupationId: 'nurse',
        specialtyIds: ['icu'],
        serviceLineIds: ['critical-care'],
        preferredCityIds: [],
        education: [{ id: 'edu-1', degree: 'کارشناسی', field: 'پرستاری' }],
        workExperience: [],
        skills: ['ICU'],
        preferredEmploymentTypes: ['full_time'],
        preferredShifts: ['rotating'],
        expectedCompensation: { basis: 'negotiable' },
        capturedAt: now,
      },
      status: 'submitted',
      hiringConfirmation: 'not_applicable',
      submittedAt: now,
      updatedAt: now,
    },
    answers: [{ id: `answer-${applicationId}`, applicationId, questionId: 'question-1', value: 4 }],
    initialStatusEvent: {
      id: `event-${applicationId}`,
      applicationId,
      toStatus: 'submitted',
      actorUserId: 'user-1',
      actorRole: 'candidate',
      createdAt: now,
    },
  };
}

test('deployed migration upgrades public jobs and creates application tables', () => {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec('PRAGMA foreign_keys = ON');
  sqlite.exec(readFileSync(join(process.cwd(), '.openai/drizzle/0003_public_jobs_read.sql'), 'utf8'));
  sqlite.exec(readFileSync(join(process.cwd(), '.openai/drizzle/0005_candidate_application_persistence.sql'), 'utf8'));
  sqlite.exec(readFileSync(join(process.cwd(), '.openai/drizzle/0007_candidate_profile_preferred_cities.sql'), 'utf8'));
  sqlite.exec(readFileSync(join(process.cwd(), '.openai/drizzle/0008_private_resume_upload_tickets.sql'), 'utf8'));
  const columns = sqlite.prepare('PRAGMA table_info(public_jobs)').all() as Array<{ name: string }>;
  assert.ok(columns.some((column) => column.name === 'expires_at'));
  const tables = sqlite.prepare(
    `SELECT name FROM sqlite_master WHERE type = 'table' AND name IN
      ('app_users', 'candidate_profiles', 'private_files', 'resume_versions', 'job_questions',
       'applications', 'application_answers', 'application_status_events', 'private_upload_tickets')`,
  ).all() as Array<{ name: string }>;
  assert.equal(tables.length, 9);
  const profileColumns = sqlite.prepare('PRAGMA table_info(candidate_profiles)').all() as Array<{ name: string }>;
  assert.ok(profileColumns.some((column) => column.name === 'preferred_city_ids_json'));
  sqlite.close();
});

test('application persistence initializes idempotently and maps submission prerequisites', async () => {
  const { sqlite, database, store } = createDatabase();
  await ensureApplicationPersistence(database);
  await ensureApplicationPersistence(database);
  seedApplicationFixtures(sqlite);
  assert.deepEqual((await store.findUserById('user-1'))?.accountRoles, ['candidate']);
  assert.equal((await store.findCandidateProfileByUserId('user-1'))?.skills[0], 'ICU');
  assert.deepEqual((await store.findCandidateProfileByUserId('user-1'))?.preferredCityIds, []);
  assert.equal((await store.findResumeVersionById('resume-1'))?.isCurrent, true);
  assert.equal((await store.findCurrentResumeVersion('profile-1'))?.id, 'resume-1');
  assert.equal((await store.findJobById('job-1'))?.expiresAt, '2026-09-27T09:00:00.000Z');
  assert.equal((await store.listJobQuestions('job-1'))[0]?.type, 'number');
  assert.equal((await store.findById('file-resume'))?.scanStatus, 'clean');
  sqlite.close();
});

test('application, answers, and initial status event commit as one batch', async () => {
  const { sqlite, database, store } = createDatabase();
  await ensureApplicationPersistence(database);
  seedApplicationFixtures(sqlite);
  const submission = sampleSubmission();
  await store.createSubmission(submission);
  const persisted = await store.findByJobAndCandidate('job-1', 'user-1');
  assert.deepEqual(persisted, submission.application);
  assert.equal((sqlite.prepare('SELECT COUNT(*) AS count FROM application_answers').get() as { count: number }).count, 1);
  assert.equal((sqlite.prepare('SELECT COUNT(*) AS count FROM application_status_events').get() as { count: number }).count, 1);
  sqlite.close();
});

test('database uniqueness maps concurrent duplicate submissions to a conflict', async () => {
  const { sqlite, database, store } = createDatabase();
  await ensureApplicationPersistence(database);
  seedApplicationFixtures(sqlite);
  await store.createSubmission(sampleSubmission());
  await assert.rejects(
    () => store.createSubmission(sampleSubmission('application-duplicate')),
    (error: unknown) => error instanceof OperationalError && error.code === 'conflict',
  );
  assert.equal((sqlite.prepare('SELECT COUNT(*) AS count FROM applications').get() as { count: number }).count, 1);
  sqlite.close();
});

test('foreign-key failure rolls back every part of a submission batch', async () => {
  const { sqlite, database, store } = createDatabase();
  await ensureApplicationPersistence(database);
  seedApplicationFixtures(sqlite);
  const submission = sampleSubmission('application-rollback', 'job-2');
  submission.answers[0] = { ...submission.answers[0], questionId: 'missing-question' };
  await assert.rejects(() => store.createSubmission(submission), /FOREIGN KEY constraint failed/);
  assert.equal((sqlite.prepare("SELECT COUNT(*) AS count FROM applications WHERE id = 'application-rollback'").get() as { count: number }).count, 0);
  assert.equal((sqlite.prepare("SELECT COUNT(*) AS count FROM application_status_events WHERE application_id = 'application-rollback'").get() as { count: number }).count, 0);
  sqlite.close();
});

test('query plans use candidate and employer application indexes', async () => {
  const { sqlite, database } = createDatabase();
  await ensureApplicationPersistence(database);
  const candidatePlan = sqlite.prepare(
    'EXPLAIN QUERY PLAN SELECT * FROM applications WHERE candidate_user_id = ? ORDER BY updated_at DESC',
  ).all('user-1') as Array<{ detail: string }>;
  const employerPlan = sqlite.prepare(
    'EXPLAIN QUERY PLAN SELECT * FROM applications WHERE job_id = ? ORDER BY submitted_at DESC',
  ).all('job-1') as Array<{ detail: string }>;
  assert.match(candidatePlan.map((step) => step.detail).join(' '), /idx_applications_candidate_updated/);
  assert.match(employerPlan.map((step) => step.detail).join(' '), /idx_applications_job_submitted/);
  sqlite.close();
});

test('only one resume version can be current for each candidate profile', async () => {
  const { sqlite, database } = createDatabase();
  await ensureApplicationPersistence(database);
  seedApplicationFixtures(sqlite);
  assert.throws(() => sqlite.prepare(
    `INSERT INTO resume_versions (id, candidate_profile_id, file_id, original_filename, created_at, is_current)
     VALUES (?, ?, ?, ?, ?, ?)`,
  ).run('resume-2', 'profile-1', 'file-resume', 'resume-2.pdf', '2026-08-27T11:00:00.000Z', 1), /UNIQUE constraint failed/);
  sqlite.close();
});

test('candidate profile upsert persists desired cities without replacing resume ownership', async () => {
  const { sqlite, database, store } = createDatabase();
  await ensureApplicationPersistence(database);
  seedApplicationFixtures(sqlite);
  const current = await store.findCandidateProfileByUserId('user-1');
  assert.ok(current);
  await store.saveCandidateProfile({
    ...current,
    displayName: 'نام تازه',
    preferredCityIds: ['tehran', 'karaj'],
    updatedAt: '2026-08-28T12:00:00.000Z',
  });
  const updated = await store.findCandidateProfileByUserId('user-1');
  assert.equal(updated?.id, 'profile-1');
  assert.equal(updated?.displayName, 'نام تازه');
  assert.deepEqual(updated?.preferredCityIds, ['tehran', 'karaj']);
  assert.equal((await store.findCurrentResumeVersion('profile-1'))?.fileId, 'file-resume');
  sqlite.close();
});

test('private resume upload tickets persist atomically, expire, and can be claimed only once', async () => {
  const { sqlite, database, store } = createDatabase();
  await ensureApplicationPersistence(database);
  seedApplicationFixtures(sqlite);
  const createdAt = '2026-08-28T09:00:00.000Z';
  const expiresAt = '2026-08-28T09:10:00.000Z';
  await store.createUploadTicket({
    file: {
      id: 'file-upload', ownerUserId: 'user-1', purpose: 'resume', objectKey: 'resume/user-1/file-upload',
      originalFilename: 'new-resume.pdf', contentType: 'application/pdf', sizeBytes: 2048,
      sha256: 'b'.repeat(64), scanStatus: 'pending', createdAt,
    },
    ticket: {
      id: 'ticket-1', fileId: 'file-upload', ownerUserId: 'user-1', tokenHash: 'token-digest', createdAt, expiresAt,
    },
  });
  assert.equal(await store.countActiveUploadTickets('user-1', createdAt), 1);
  assert.equal((await store.findUploadTicketByTokenHash('token-digest'))?.fileId, 'file-upload');
  assert.equal((await store.findById('file-upload'))?.scanStatus, 'pending');
  assert.equal(await store.claimUploadTicket('ticket-1', '2026-08-28T09:01:00.000Z'), true);
  assert.equal(await store.claimUploadTicket('ticket-1', '2026-08-28T09:02:00.000Z'), false);
  assert.equal(await store.countActiveUploadTickets('user-1', '2026-08-28T09:02:00.000Z'), 0);
  sqlite.close();
});

test('creating a current resume version atomically replaces the previous current version', async () => {
  const { sqlite, database, store } = createDatabase();
  await ensureApplicationPersistence(database);
  seedApplicationFixtures(sqlite);
  sqlite.prepare(
    `INSERT INTO private_files
      (id, owner_user_id, purpose, object_key, original_filename, content_type, size_bytes, sha256, scan_status, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run('file-resume-new', 'user-1', 'resume', 'resume/user-1/new', 'new.pdf', 'application/pdf', 2048, 'c'.repeat(64), 'clean', '2026-08-28T09:00:00.000Z');
  await store.createCurrentResumeVersion({
    id: 'resume-new', candidateProfileId: 'profile-1', fileId: 'file-resume-new', originalFilename: 'new.pdf',
    createdAt: '2026-08-28T09:00:00.000Z', isCurrent: true,
  });
  assert.equal((await store.findResumeVersionById('resume-1'))?.isCurrent, false);
  assert.equal((await store.findCurrentResumeVersion('profile-1'))?.id, 'resume-new');
  assert.equal((sqlite.prepare('SELECT COUNT(*) AS count FROM resume_versions WHERE candidate_profile_id = ? AND is_current = 1').get('profile-1') as { count: number }).count, 1);
  sqlite.close();
});

test('preview application-question migration is idempotent and preserves conditional schema', async () => {
  const { sqlite, database } = createDatabase();
  await ensureApplicationPersistence(database);
  seedApplicationFixtures(sqlite);
  sqlite.prepare(
    `INSERT INTO public_jobs
      (id, organization_id, location_id, title, category, schedule_text, salary_text, available_from_text,
       description, requirements_json, status, published_at, expires_at, created_at, updated_at)
     SELECT ?, organization_id, location_id, ?, category, schedule_text, salary_text, available_from_text,
            description, requirements_json, status, published_at, expires_at, created_at, updated_at
     FROM public_jobs WHERE id = ?`,
  ).run('icu', 'پرستار ICU پیش‌نمایش', 'job-1');
  const migration = readFileSync(join(process.cwd(), '.openai/drizzle/0009_preview_application_questions.sql'), 'utf8');
  sqlite.exec(migration);
  sqlite.exec(migration);
  assert.equal((sqlite.prepare("SELECT COUNT(*) AS count FROM job_questions WHERE job_id = 'icu'").get() as { count: number }).count, 6);
  const conditional = sqlite.prepare("SELECT condition_json FROM job_questions WHERE id = 'icu-q-years'").get() as { condition_json: string };
  assert.deepEqual(JSON.parse(conditional.condition_json), { questionId: 'icu-q-experience', operator: 'equals', value: true });
  sqlite.close();
});

test('workflow reads hydrate job context and status history for both audiences', async () => {
  const { sqlite, database, store } = createDatabase();
  await ensureApplicationPersistence(database);
  seedApplicationFixtures(sqlite);
  await store.createSubmission(sampleSubmission());

  const candidateItems = await store.listForCandidate('user-1');
  assert.equal(candidateItems.length, 1);
  assert.equal(candidateItems[0]?.job.organizationId, 'org-1');
  assert.equal(candidateItems[0]?.job.organizationName, 'مرکز نمونه');
  assert.equal(candidateItems[0]?.job.cityName, 'تهران');
  assert.equal(candidateItems[0]?.statusHistory[0]?.toStatus, 'submitted');

  const employerItems = await store.listForJob('job-1');
  assert.equal(employerItems[0]?.application.profileSnapshot.mobileE164, '+989121234567');
  assert.equal(await store.findJobOrganizationId('job-1'), 'org-1');
  assert.equal(await store.findJobOrganizationId('missing'), null);
  sqlite.close();
});

test('status and candidate confirmation updates append history atomically and reject stale writes', async () => {
  const { sqlite, database, store } = createDatabase();
  await ensureApplicationPersistence(database);
  seedApplicationFixtures(sqlite);
  const submission = sampleSubmission();
  await store.createSubmission(submission);

  await store.transitionApplication({
    applicationId: 'application-1',
    expectedStatus: 'submitted',
    expectedUpdatedAt: submission.application.updatedAt,
    nextStatus: 'under_review',
    hiringConfirmation: 'not_applicable',
    updatedAt: '2026-08-28T09:00:00.000Z',
    statusEvent: {
      id: 'event-review',
      applicationId: 'application-1',
      fromStatus: 'submitted',
      toStatus: 'under_review',
      actorUserId: 'user-1',
      actorRole: 'employer',
      createdAt: '2026-08-28T09:00:00.000Z',
    },
  });
  await store.transitionApplication({
    applicationId: 'application-1',
    expectedStatus: 'under_review',
    expectedUpdatedAt: '2026-08-28T09:00:00.000Z',
    nextStatus: 'selected',
    hiringConfirmation: 'pending_candidate',
    updatedAt: '2026-08-28T09:30:00.000Z',
    statusEvent: {
      id: 'event-selected',
      applicationId: 'application-1',
      fromStatus: 'under_review',
      toStatus: 'selected',
      actorUserId: 'user-1',
      actorRole: 'employer',
      createdAt: '2026-08-28T09:30:00.000Z',
    },
  });
  await store.updateHiringConfirmation({
    applicationId: 'application-1',
    expectedUpdatedAt: '2026-08-28T09:30:00.000Z',
    nextConfirmation: 'confirmed',
    updatedAt: '2026-08-28T10:00:00.000Z',
    statusEvent: {
      id: 'event-confirmed',
      applicationId: 'application-1',
      fromStatus: 'selected',
      toStatus: 'selected',
      actorUserId: 'user-1',
      actorRole: 'candidate',
      reason: 'candidate_confirmed_hire',
      createdAt: '2026-08-28T10:00:00.000Z',
    },
  });

  const item = await store.findWorkflowItemById('application-1');
  assert.equal(item?.application.status, 'selected');
  assert.equal(item?.application.hiringConfirmation, 'confirmed');
  assert.deepEqual(item?.statusHistory.map((event) => event.id), [
    'event-application-1',
    'event-review',
    'event-selected',
    'event-confirmed',
  ]);

  await assert.rejects(
    () => store.transitionApplication({
      applicationId: 'application-1',
      expectedStatus: 'submitted',
      expectedUpdatedAt: submission.application.updatedAt,
      nextStatus: 'rejected',
      hiringConfirmation: 'not_applicable',
      updatedAt: '2026-08-28T11:00:00.000Z',
      statusEvent: {
        id: 'event-stale',
        applicationId: 'application-1',
        fromStatus: 'submitted',
        toStatus: 'rejected',
        actorUserId: 'user-1',
        actorRole: 'employer',
        createdAt: '2026-08-28T11:00:00.000Z',
      },
    }),
    (error: unknown) => error instanceof OperationalError && error.code === 'conflict',
  );
  assert.equal((sqlite.prepare("SELECT COUNT(*) AS count FROM application_status_events WHERE id = 'event-stale'").get() as { count: number }).count, 0);
  sqlite.close();
});

test('engagement migration is idempotent and creates indexed private communication tables', async () => {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec('PRAGMA foreign_keys = ON');
  sqlite.exec(readFileSync(join(process.cwd(), '.openai/drizzle/0003_public_jobs_read.sql'), 'utf8'));
  sqlite.exec(readFileSync(join(process.cwd(), '.openai/drizzle/0005_candidate_application_persistence.sql'), 'utf8'));
  const migration = readFileSync(join(process.cwd(), '.openai/drizzle/0010_application_engagement.sql'), 'utf8');
  sqlite.exec(migration);
  sqlite.exec(migration);
  const tables = sqlite.prepare(
    `SELECT name FROM sqlite_master WHERE type = 'table' AND name IN
      ('application_conversations', 'application_messages', 'application_employer_notes',
       'interview_proposals', 'interview_options', 'notifications')`,
  ).all() as Array<{ name: string }>;
  assert.equal(tables.length, 6);
  const indexes = sqlite.prepare(
    `SELECT name FROM sqlite_master WHERE type = 'index' AND name IN
      ('idx_application_messages_conversation_created', 'idx_application_messages_sender_created',
       'idx_notifications_user_unread_created')`,
  ).all() as Array<{ name: string }>;
  assert.equal(indexes.length, 3);
  sqlite.close();
});

test('D1 engagement store persists one conversation, private notes, message reads, and owner-scoped notifications', async () => {
  const { sqlite, database, store } = createDatabase();
  await ensureApplicationPersistence(database);
  seedApplicationFixtures(sqlite);
  await store.createSubmission(sampleSubmission());
  const engagement = new D1ApplicationEngagementStore(database);
  const messageNotification: PersistedNotification = {
    id: 'notification-message',
    userId: 'employer-1',
    type: 'message_received',
    title: 'پیام جدید',
    body: 'یک پیام تازه دارید.',
    entityType: 'application',
    entityId: 'application-1',
    createdAt: '2026-08-28T12:00:00.000Z',
  };
  await engagement.addMessage({
    conversationId: 'conversation-1',
    applicationId: 'application-1',
    organizationId: 'org-1',
    candidateUserId: 'user-1',
    message: {
      id: 'message-1',
      senderUserId: 'user-1',
      senderRole: 'candidate',
      body: 'برای مصاحبه آماده‌ام.',
      createdAt: '2026-08-28T12:00:00.000Z',
    },
    notifications: [messageNotification],
  });
  await engagement.addEmployerNote({
    applicationId: 'application-1',
    organizationId: 'org-1',
    note: {
      id: 'note-1',
      authorUserId: 'employer-1',
      body: 'سابقه بررسی شود.',
      createdAt: '2026-08-28T12:05:00.000Z',
    },
  });
  assert.equal((await engagement.readEngagement({ applicationId: 'application-1', includeEmployerNotes: false })).employerNotes, undefined);
  assert.equal((await engagement.readEngagement({ applicationId: 'application-1', includeEmployerNotes: true })).employerNotes?.length, 1);
  await engagement.markMessagesRead({
    applicationId: 'application-1',
    readerRole: 'employer',
    readAt: '2026-08-28T12:10:00.000Z',
  });
  assert.equal((await engagement.readEngagement({ applicationId: 'application-1', includeEmployerNotes: true })).messages[0]?.readAt, '2026-08-28T12:10:00.000Z');
  assert.deepEqual(await engagement.listOrganizationNotificationRecipients('org-1'), ['employer-1']);
  assert.equal((await engagement.listNotifications('employer-1'))[0]?.id, 'notification-message');
  assert.deepEqual(await engagement.listNotifications('user-1'), []);
  assert.equal(await engagement.markNotificationsRead({
    userId: 'employer-1',
    notificationIds: ['notification-message'],
    readAt: '2026-08-28T12:15:00.000Z',
  }), 1);
  assert.equal((await engagement.listNotifications('employer-1'))[0]?.readAt, '2026-08-28T12:15:00.000Z');
  sqlite.close();
});

test('interview proposal and candidate selection update status, history, options, and notifications atomically', async () => {
  const { sqlite, database, store } = createDatabase();
  await ensureApplicationPersistence(database);
  seedApplicationFixtures(sqlite);
  await store.createSubmission(sampleSubmission());
  sqlite.prepare("UPDATE applications SET status = 'under_review', updated_at = ? WHERE id = ?")
    .run('2026-08-28T11:00:00.000Z', 'application-1');
  const engagement = new D1ApplicationEngagementStore(database);
  const target = await engagement.findTargetById('application-1');
  assert.ok(target);
  await engagement.createInterviewProposal({
    target,
    proposal: {
      id: 'proposal-1',
      proposedByUserId: 'employer-1',
      method: 'video',
      options: [
        { id: 'option-1', startsAt: '2026-08-30T09:00:00.000Z', endsAt: '2026-08-30T09:30:00.000Z' },
        { id: 'option-2', startsAt: '2026-08-31T09:00:00.000Z', endsAt: '2026-08-31T09:30:00.000Z' },
      ],
      status: 'proposed',
      createdAt: '2026-08-28T12:00:00.000Z',
    },
    nextStatus: 'interview_proposed',
    statusEvent: {
      id: 'event-proposed',
      applicationId: 'application-1',
      fromStatus: 'under_review',
      toStatus: 'interview_proposed',
      actorUserId: 'employer-1',
      actorRole: 'employer',
      createdAt: '2026-08-28T12:00:00.000Z',
    },
    notification: {
      id: 'notification-proposed',
      userId: 'user-1',
      type: 'interview_proposed',
      title: 'پیشنهاد مصاحبه',
      body: 'زمان‌های تازه',
      entityType: 'application',
      entityId: 'application-1',
      createdAt: '2026-08-28T12:00:00.000Z',
    },
  });
  const proposedTarget = await engagement.findTargetById('application-1');
  assert.equal(proposedTarget?.applicationStatus, 'interview_proposed');
  assert.equal((await engagement.readEngagement({ applicationId: 'application-1', includeEmployerNotes: false })).interviewProposals[0]?.options.length, 2);
  assert.equal((await engagement.listNotifications('user-1'))[0]?.type, 'interview_proposed');
  assert.ok(proposedTarget);
  await engagement.respondToInterviewProposal({
    target: proposedTarget,
    proposalId: 'proposal-1',
    optionId: 'option-2',
    proposalStatus: 'scheduled',
    nextStatus: 'interview_scheduled',
    respondedAt: '2026-08-28T12:30:00.000Z',
    statusEvent: {
      id: 'event-scheduled',
      applicationId: 'application-1',
      fromStatus: 'interview_proposed',
      toStatus: 'interview_scheduled',
      actorUserId: 'user-1',
      actorRole: 'candidate',
      createdAt: '2026-08-28T12:30:00.000Z',
    },
    notification: {
      id: 'notification-scheduled',
      userId: 'employer-1',
      type: 'interview_scheduled',
      title: 'زمان انتخاب شد',
      body: 'کارجو زمان را انتخاب کرد.',
      entityType: 'application',
      entityId: 'application-1',
      createdAt: '2026-08-28T12:30:00.000Z',
    },
  });
  assert.equal((await engagement.findTargetById('application-1'))?.applicationStatus, 'interview_scheduled');
  const proposal = (await engagement.readEngagement({ applicationId: 'application-1', includeEmployerNotes: true })).interviewProposals[0];
  assert.equal(proposal?.status, 'scheduled');
  assert.equal(proposal?.selectedOptionId, 'option-2');
  assert.equal((sqlite.prepare("SELECT COUNT(*) AS count FROM application_status_events WHERE id IN ('event-proposed', 'event-scheduled')").get() as { count: number }).count, 2);
  assert.equal((await engagement.listNotifications('employer-1'))[0]?.type, 'interview_scheduled');
  sqlite.close();
});

test('stale interview write creates neither proposal nor notification', async () => {
  const { sqlite, database, store } = createDatabase();
  await ensureApplicationPersistence(database);
  seedApplicationFixtures(sqlite);
  await store.createSubmission(sampleSubmission());
  sqlite.prepare("UPDATE applications SET status = 'under_review', updated_at = ? WHERE id = ?")
    .run('2026-08-28T11:00:00.000Z', 'application-1');
  const engagement = new D1ApplicationEngagementStore(database);
  const stale = {
    ...(await engagement.findTargetById('application-1'))!,
    applicationUpdatedAt: '2026-08-28T10:59:00.000Z',
  };
  await assert.rejects(
    () => engagement.createInterviewProposal({
      target: stale,
      proposal: {
        id: 'proposal-stale',
        proposedByUserId: 'employer-1',
        method: 'phone',
        options: [
          { id: 'option-stale-1', startsAt: '2026-08-30T09:00:00.000Z', endsAt: '2026-08-30T09:30:00.000Z' },
          { id: 'option-stale-2', startsAt: '2026-08-31T09:00:00.000Z', endsAt: '2026-08-31T09:30:00.000Z' },
        ],
        status: 'proposed',
        createdAt: '2026-08-28T12:00:00.000Z',
      },
      nextStatus: 'interview_proposed',
      statusEvent: {
        id: 'event-stale-proposal',
        applicationId: 'application-1',
        fromStatus: 'under_review',
        toStatus: 'interview_proposed',
        actorUserId: 'employer-1',
        actorRole: 'employer',
        createdAt: '2026-08-28T12:00:00.000Z',
      },
      notification: {
        id: 'notification-stale',
        userId: 'user-1',
        type: 'interview_proposed',
        title: 'نباید ساخته شود',
        body: 'نباید ساخته شود',
        entityType: 'application',
        entityId: 'application-1',
        createdAt: '2026-08-28T12:00:00.000Z',
      },
    }),
    (error: unknown) => error instanceof OperationalError && error.code === 'conflict',
  );
  assert.equal((sqlite.prepare("SELECT COUNT(*) AS count FROM interview_proposals WHERE id = 'proposal-stale'").get() as { count: number }).count, 0);
  assert.equal((sqlite.prepare("SELECT COUNT(*) AS count FROM notifications WHERE id = 'notification-stale'").get() as { count: number }).count, 0);
  sqlite.close();
});
