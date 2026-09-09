import assert from 'node:assert/strict';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import test from 'node:test';
import { RetentionPreviewService } from '../lib/application/retention-preview-service.js';
import type { AuthenticatedPrincipal } from '../lib/domain/access-control.js';
import { D1RetentionPreviewStore, ensureRetentionPreviewPersistence } from '../lib/infrastructure/d1-retention-preview-store.js';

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

function adapter(sqlite: DatabaseSync): D1Database {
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

const admin: AuthenticatedPrincipal = {
  userId: 'admin-1', accountStatus: 'active', accountRoles: [], staffRoles: ['admin'], organizationMemberships: [],
};

test('retention preview is admin-only, aggregate-only, and can never enable deletion', async () => {
  const inventory = {
    unclaimedPrivateFiles: 2,
    blockedOrFailedPrivateFiles: 3,
    expiredUploadTickets: 4,
    consumedUploadTicketsPastAuditWindow: 5,
    deletionPendingAccounts: 2,
    accountsPastRecoveryWindow: 1,
    protectedReferencedFiles: 6,
    openReportHolds: 2,
  };
  const service = new RetentionPreviewService({ readInventory: async () => inventory });
  const preview = await service.read(admin, '2026-09-04T12:00:00.000Z', false);
  assert.equal(preview.mode, 'dry_run_only');
  assert.equal(preview.deletionEnabled, false);
  assert.equal(preview.containsPersonalData, false);
  assert.equal(preview.summary.fileReviewCandidates, 5);
  assert.equal(preview.summary.expiredTicketRecords, 9);
  assert.equal(JSON.stringify(preview).includes('admin-1'), false);
  await assert.rejects(
    () => service.read({ ...admin, staffRoles: ['support'] }, '2026-09-04T12:00:00.000Z', false),
    (error: unknown) => error instanceof Error && error.message.includes('فقط مدیر سیستم'),
  );
});

test('D1 inventory separates unreferenced review candidates from protected files', async () => {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec('PRAGMA foreign_keys = ON');
  const database = adapter(sqlite);
  await ensureRetentionPreviewPersistence(database);
  sqlite.exec(`
    INSERT INTO app_users (id, mobile_e164, account_status, account_roles_json, created_at, updated_at, deletion_requested_at) VALUES
      ('candidate-1', '+989120000001', 'deletion_pending', '["candidate"]', '2026-07-01T00:00:00.000Z', '2026-07-01T00:00:00.000Z', '2026-07-01T00:00:00.000Z');
    INSERT INTO candidate_profiles
      (id, user_id, occupation_id, specialty_ids_json, service_line_ids_json, preferred_city_ids_json,
       education_json, work_experience_json, skills_json, preferred_employment_types_json, preferred_shifts_json,
       completion_percent, updated_at)
    VALUES ('profile-1', 'candidate-1', 'nurse', '[]', '[]', '[]', '[]', '[]', '[]', '[]', '[]', 50, '2026-07-01T00:00:00.000Z');
    INSERT INTO private_files
      (id, owner_user_id, purpose, object_key, original_filename, content_type, size_bytes, sha256, scan_status, created_at)
    VALUES
      ('file-unclaimed', 'candidate-1', 'resume', 'private/u', 'u.pdf', 'application/pdf', 10, 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', 'pending', '2026-08-01T00:00:00.000Z'),
      ('file-blocked', 'candidate-1', 'resume', 'private/b', 'b.pdf', 'application/pdf', 10, 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb', 'blocked', '2026-08-01T00:00:00.000Z'),
      ('file-resume', 'candidate-1', 'resume', 'private/r', 'r.pdf', 'application/pdf', 10, 'cccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc', 'clean', '2026-08-01T00:00:00.000Z');
    INSERT INTO private_upload_tickets
      (id, file_id, owner_user_id, token_hash, created_at, expires_at, consumed_at)
    VALUES
      ('ticket-u', 'file-unclaimed', 'candidate-1', 'hash-u', '2026-08-01T00:00:00.000Z', '2026-08-01T01:00:00.000Z', NULL),
      ('ticket-r', 'file-resume', 'candidate-1', 'hash-r', '2026-08-01T00:00:00.000Z', '2026-08-01T01:00:00.000Z', '2026-08-01T00:30:00.000Z');
    INSERT INTO resume_versions (id, candidate_profile_id, file_id, original_filename, created_at, is_current)
    VALUES ('resume-1', 'profile-1', 'file-resume', 'r.pdf', '2026-08-01T00:30:00.000Z', 1);
  `);
  const preview = await new RetentionPreviewService(new D1RetentionPreviewStore(database))
    .read(admin, '2026-09-04T12:00:00.000Z', false);
  assert.equal(preview.summary.fileReviewCandidates, 2);
  assert.equal(preview.summary.protectedReferencedFiles, 1);
  assert.equal(preview.summary.expiredTicketRecords, 2);
  assert.equal(preview.summary.accountsPastRecoveryWindow, 1);
  assert.equal(preview.deletionEnabled, false);
  sqlite.close();
});
