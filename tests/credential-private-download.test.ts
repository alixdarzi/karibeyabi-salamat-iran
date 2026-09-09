import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import test from 'node:test';
import {
  APPLICATION_SCHEMA_STATEMENTS,
  JOB_SCHEMA_STATEMENTS,
  PRIVATE_DOWNLOAD_AND_CREDENTIAL_SCHEMA_STATEMENTS,
} from '../db/schema.js';
import { CredentialService } from '../lib/application/credential-service.js';
import { OperationalError } from '../lib/application/errors.js';
import { PrivateDownloadService } from '../lib/application/private-download-service.js';
import type { AuthenticatedPrincipal } from '../lib/domain/access-control.js';
import { D1CredentialFileStore } from '../lib/infrastructure/d1-credential-file-store.js';

class SqlitePreparedStatement {
  constructor(private readonly sqlite: DatabaseSync, private readonly sql: string, private readonly values: SQLInputValue[] = []) {}
  bind(...values: SQLInputValue[]): SqlitePreparedStatement { return new SqlitePreparedStatement(this.sqlite, this.sql, values); }
  async first<T>(): Promise<T | null> { return (this.sqlite.prepare(this.sql).get(...this.values) as T | undefined) ?? null; }
  async all<T>(): Promise<{ results: T[]; success: true; meta: { changes: number } }> {
    return { results: this.sqlite.prepare(this.sql).all(...this.values) as T[], success: true, meta: { changes: 0 } };
  }
  async run(): Promise<{ results: never[]; success: true; meta: { changes: number } }> {
    const result = this.sqlite.prepare(this.sql).run(...this.values);
    return { results: [], success: true, meta: { changes: Number(result.changes) } };
  }
  execute(): number { return Number(this.sqlite.prepare(this.sql).run(...this.values).changes); }
}

function createAdapter(sqlite: DatabaseSync): D1Database {
  return {
    prepare: (sql: string) => new SqlitePreparedStatement(sqlite, sql),
    batch: async (statements: SqlitePreparedStatement[]) => {
      sqlite.exec('BEGIN IMMEDIATE');
      try {
        const results = statements.map((statement) => ({ results: [], success: true, meta: { changes: statement.execute() } }));
        sqlite.exec('COMMIT');
        return results;
      } catch (error) {
        sqlite.exec('ROLLBACK');
        throw error;
      }
    },
  } as unknown as D1Database;
}

const now = '2026-08-28T16:00:00.000Z';

function principal(input: Partial<AuthenticatedPrincipal> & Pick<AuthenticatedPrincipal, 'userId'>): AuthenticatedPrincipal {
  return {
    userId: input.userId,
    accountStatus: input.accountStatus ?? 'active',
    accountRoles: input.accountRoles ?? [],
    staffRoles: input.staffRoles ?? [],
    organizationMemberships: input.organizationMemberships ?? [],
  };
}

function setup() {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec('PRAGMA foreign_keys = ON');
  sqlite.exec([
    ...JOB_SCHEMA_STATEMENTS,
    ...APPLICATION_SCHEMA_STATEMENTS,
    ...PRIVATE_DOWNLOAD_AND_CREDENTIAL_SCHEMA_STATEMENTS,
  ].join(';\n'));
  const insertUser = sqlite.prepare(
    `INSERT INTO app_users (id, mobile_e164, account_status, account_roles_json, created_at, updated_at)
     VALUES (?, ?, 'active', ?, ?, ?)`,
  );
  insertUser.run('candidate-1', '+989120000011', '["candidate"]', now, now);
  insertUser.run('employer-1', '+989120000012', '["employer"]', now, now);
  insertUser.run('employer-2', '+989120000013', '["employer"]', now, now);
  insertUser.run('moderator-1', '+989120000014', '[]', now, now);
  insertUser.run('support-1', '+989120000015', '[]', now, now);
  sqlite.prepare(
    `INSERT INTO public_organizations (id, public_name, verification_status, created_at, updated_at)
     VALUES ('org-1', 'مرکز سپیدار', 'verified', ?, ?)`,
  ).run(now, now);
  sqlite.prepare(
    `INSERT INTO public_job_locations (id, organization_id, city_id, city_name, district, show_approximate_location)
     VALUES ('location-1', 'org-1', 'tehran', 'تهران', 'پاسداران', 0)`,
  ).run();
  sqlite.prepare(
    `INSERT INTO public_jobs
      (id, organization_id, location_id, title, category, schedule_text, salary_text,
       available_from_text, description, requirements_json, status, published_at, created_at, updated_at)
     VALUES ('job-1', 'org-1', 'location-1', 'پرستار ICU', 'پرستاری', 'تمام‌وقت',
             'توافقی', 'فوری', 'شرح', '[]', 'active_verified', ?, ?, ?)`,
  ).run(now, now, now);
  sqlite.prepare(
    `INSERT INTO candidate_profiles
      (id, user_id, display_name, occupation_id, completion_percent, updated_at)
     VALUES ('profile-1', 'candidate-1', 'کارجوی آزمون', 'nurse', 100, ?)`,
  ).run(now);
  const insertFile = sqlite.prepare(
    `INSERT INTO private_files
      (id, owner_user_id, purpose, object_key, original_filename, content_type,
       size_bytes, sha256, scan_status, created_at)
     VALUES (?, 'candidate-1', ?, ?, ?, ?, 128, ?, 'clean', ?)`,
  );
  insertFile.run('resume-file', 'resume', 'resume/candidate-1/resume-file', 'resume.pdf', 'application/pdf', 'a'.repeat(64), now);
  insertFile.run('credential-file', 'professional_credential', 'professional_credential/candidate-1/credential-file', 'license.png', 'image/png', 'b'.repeat(64), now);
  insertFile.run('credential-file-2', 'professional_credential', 'professional_credential/candidate-1/credential-file-2', 'license-new.pdf', 'application/pdf', 'c'.repeat(64), now);
  sqlite.prepare(
    `INSERT INTO resume_versions (id, candidate_profile_id, file_id, original_filename, created_at, is_current)
     VALUES ('resume-1', 'profile-1', 'resume-file', 'resume.pdf', ?, 1)`,
  ).run(now);
  sqlite.prepare(
    `INSERT INTO applications
      (id, job_id, candidate_user_id, resume_version_id, profile_snapshot_json, status,
       hiring_confirmation, submitted_at, updated_at)
     VALUES ('application-1', 'job-1', 'candidate-1', 'resume-1', '{}', 'under_review',
             'not_applicable', ?, ?)`,
  ).run(now, now);
  const database = createAdapter(sqlite);
  const store = new D1CredentialFileStore(database);
  let idSequence = 0;
  let tokenSequence = 0;
  const ids = { create(scope: string) { idSequence += 1; return `${scope}-${idSequence}`; } };
  const credentialService = new CredentialService({ repository: store, ids: ids as never });
  const downloadService = new PrivateDownloadService({
    repository: store,
    ids: ids as never,
    tokens: {
      create() { tokenSequence += 1; return `download-secret-${tokenSequence}`; },
      async hash(value) { return `hash:${value}`; },
    },
  });
  const candidate = principal({ userId: 'candidate-1', accountRoles: ['candidate'] });
  const employer = principal({
    userId: 'employer-1',
    accountRoles: ['employer'],
    organizationMemberships: [{ organizationId: 'org-1', role: 'owner', status: 'active' }],
  });
  const otherEmployer = principal({
    userId: 'employer-2',
    accountRoles: ['employer'],
    organizationMemberships: [{ organizationId: 'org-other', role: 'owner', status: 'active' }],
  });
  const moderator = principal({ userId: 'moderator-1', staffRoles: ['moderator'] });
  const support = principal({ userId: 'support-1', staffRoles: ['support'] });
  return { sqlite, credentialService, downloadService, candidate, employer, otherEmployer, moderator, support };
}

async function submitCredential(state: ReturnType<typeof setup>) {
  return state.credentialService.createCandidate(state.candidate, {
    type: 'professional_license',
    label: 'کارت نظام پرستاری',
    licenseNumber: 'RN-123456',
    expiresOn: '2028-08-28',
    evidenceFileId: 'credential-file',
  }, now);
}

test('candidate submits only owned clean professional evidence and admin queue masks license numbers', async () => {
  const state = setup();
  const candidateWorkspace = await submitCredential(state);
  assert.equal(candidateWorkspace.credentials.length, 1);
  assert.equal(candidateWorkspace.credentials[0]?.licenseNumber, 'RN-123456');
  const adminWorkspace = await state.credentialService.listAdmin(state.moderator);
  assert.equal(adminWorkspace.credentials.length, 1);
  assert.equal(adminWorkspace.credentials[0]?.maskedLicenseNumber, '••••456');
  assert.doesNotMatch(JSON.stringify(adminWorkspace), /RN-123456/);
  await assert.rejects(
    () => state.credentialService.listAdmin(state.support),
    (error: unknown) => error instanceof OperationalError && error.code === 'forbidden',
  );
  await assert.rejects(
    () => state.credentialService.createCandidate(state.candidate, {
      type: 'degree', label: 'مدرک تکراری', evidenceFileId: 'credential-file',
    }, now),
    (error: unknown) => error instanceof OperationalError && error.code === 'conflict',
  );
  state.sqlite.close();
});

test('credential review is reasoned, optimistic, and resubmission returns it to pending', async () => {
  const state = setup();
  const created = await submitCredential(state);
  const credential = created.credentials[0]!;
  const afterReview = await state.credentialService.reviewAdmin(state.moderator, credential.id, {
    action: 'request_changes',
    reason: 'تصویر فعلی خوانا نیست و نسخه واضح‌تری باید بارگذاری شود.',
    expectedUpdatedAt: credential.updatedAt,
  }, '2026-08-28T16:01:00.000Z');
  assert.equal(afterReview.credentials.length, 0);
  await assert.rejects(
    () => state.credentialService.reviewAdmin(state.moderator, credential.id, {
      action: 'approve', reason: 'تلاش قدیمی نباید اقدام تازه‌ای ثبت کند.', expectedUpdatedAt: credential.updatedAt,
    }, '2026-08-28T16:01:00.000Z'),
    (error: unknown) => error instanceof OperationalError && error.code === 'conflict',
  );
  const actionsBefore = state.sqlite.prepare(`SELECT COUNT(*) AS count FROM credential_review_actions`).get() as { count: number };
  assert.equal(actionsBefore.count, 1);
  const resubmitted = await state.credentialService.resubmitCandidate(state.candidate, credential.id, {
    type: 'professional_license',
    label: 'کارت نظام پرستاری خوانا',
    licenseNumber: 'RN-123456',
    evidenceFileId: 'credential-file-2',
    expectedUpdatedAt: '2026-08-28T16:01:00.000Z',
  }, '2026-08-28T16:02:00.000Z');
  assert.equal(resubmitted.credentials[0]?.reviewStatus, 'pending');
  assert.equal((await state.credentialService.listAdmin(state.moderator)).credentials.length, 1);
  state.sqlite.close();
});

test('resume ticket resolves the exact application snapshot and rejects an unrelated employer', async () => {
  const state = setup();
  const ticket = await state.downloadService.createTicket(state.employer, {
    resourceType: 'application_resume', resourceId: 'application-1',
  }, now);
  assert.equal(ticket.fileId, 'resume-file');
  assert.match(ticket.downloadUrl, /download-secret-1/);
  const stored = state.sqlite.prepare(
    `SELECT token_hash, resource_type, resource_id FROM private_download_tickets`,
  ).get() as { token_hash: string; resource_type: string; resource_id: string };
  assert.equal(stored.resource_type, 'application_resume');
  assert.equal(stored.resource_id, 'application-1');
  assert.doesNotMatch(stored.token_hash, /^download-secret/);
  await assert.rejects(
    () => state.downloadService.createTicket(state.otherEmployer, {
      resourceType: 'application_resume', resourceId: 'application-1',
    }, now),
    (error: unknown) => error instanceof OperationalError && error.code === 'forbidden',
  );
  const prepared = await state.downloadService.prepareDownload(
    state.employer,
    'resume-file',
    'download-secret-1',
    '2026-08-28T16:01:00.000Z',
  );
  assert.equal(prepared.file.id, 'resume-file');
  await state.downloadService.consume(prepared.ticket, '2026-08-28T16:01:01.000Z');
  await assert.rejects(
    () => state.downloadService.prepareDownload(
      state.employer, 'resume-file', 'download-secret-1', '2026-08-28T16:01:01.000Z',
    ),
    (error: unknown) => error instanceof OperationalError && error.code === 'unauthorized',
  );
  const access = state.sqlite.prepare(
    `SELECT action FROM private_file_access_events ORDER BY occurred_at, id`,
  ).all() as Array<{ action: string }>;
  assert.deepEqual(access.map((item) => item.action), ['download_ticket_created', 'download_completed']);
  state.sqlite.close();
});

test('credential evidence is available to owner and reviewer only while it remains pending', async () => {
  const state = setup();
  const created = await submitCredential(state);
  const credential = created.credentials[0]!;
  const reviewerTicket = await state.downloadService.createTicket(state.moderator, {
    resourceType: 'credential_evidence', resourceId: credential.id,
  }, now);
  assert.equal(reviewerTicket.fileId, 'credential-file');
  const ownerTicket = await state.downloadService.createTicket(state.candidate, {
    resourceType: 'credential_evidence', resourceId: credential.id,
  }, now);
  assert.equal(ownerTicket.fileId, 'credential-file');
  await assert.rejects(
    () => state.downloadService.createTicket(state.support, {
      resourceType: 'credential_evidence', resourceId: credential.id,
    }, now),
    (error: unknown) => error instanceof OperationalError && error.code === 'forbidden',
  );
  await state.credentialService.reviewAdmin(state.moderator, credential.id, {
    action: 'approve', reason: 'شماره مجوز و فایل مدرک با اطلاعات ثبت‌شده تطبیق داده شد.', expectedUpdatedAt: credential.updatedAt,
  }, '2026-08-28T16:03:00.000Z');
  await assert.rejects(
    () => state.downloadService.createTicket(state.moderator, {
      resourceType: 'credential_evidence', resourceId: credential.id,
    }, '2026-08-28T16:04:00.000Z'),
    (error: unknown) => error instanceof OperationalError && error.code === 'forbidden',
  );
  state.sqlite.close();
});

test('same-millisecond duplicate consume creates no duplicate completion access event', async () => {
  const state = setup();
  const ticket = await state.downloadService.createTicket(state.candidate, {
    resourceType: 'owned_resume', resourceId: 'resume-1',
  }, now);
  const prepared = await state.downloadService.prepareDownload(
    state.candidate, ticket.fileId, 'download-secret-1', '2026-08-28T16:01:00.000Z',
  );
  await state.downloadService.consume(prepared.ticket, '2026-08-28T16:01:01.000Z');
  await assert.rejects(
    () => state.downloadService.consume(prepared.ticket, '2026-08-28T16:01:01.000Z'),
    (error: unknown) => error instanceof OperationalError && error.code === 'conflict',
  );
  const completed = state.sqlite.prepare(
    `SELECT COUNT(*) AS count FROM private_file_access_events WHERE action = 'download_completed'`,
  ).get() as { count: number };
  assert.equal(completed.count, 1);
  state.sqlite.close();
});

test('private download and credential migration is idempotent and indexes sensitive lookups', () => {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec('PRAGMA foreign_keys = ON');
  sqlite.exec([...JOB_SCHEMA_STATEMENTS, ...APPLICATION_SCHEMA_STATEMENTS].join(';\n'));
  const migration = readFileSync(join(process.cwd(), '.openai/drizzle/0014_private_downloads_and_credentials.sql'), 'utf8');
  sqlite.exec(migration);
  sqlite.exec(migration);
  const tables = sqlite.prepare(
    `SELECT name FROM sqlite_schema WHERE type = 'table' AND name IN
      ('candidate_credentials', 'credential_review_actions', 'private_download_tickets', 'private_file_access_events')`,
  ).all() as Array<{ name: string }>;
  assert.equal(tables.length, 4);
  const indexes = sqlite.prepare(
    `SELECT name FROM sqlite_schema WHERE type = 'index' AND name IN
      ('idx_candidate_credentials_review_queue', 'idx_private_download_tickets_viewer_active',
       'idx_private_file_access_events_file_time')`,
  ).all() as Array<{ name: string }>;
  assert.equal(indexes.length, 3);
  sqlite.close();
});
