import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import test from 'node:test';
import {
  ADMIN_OPERATIONS_SCHEMA_STATEMENTS,
  APPLICATION_SCHEMA_STATEMENTS,
  EMPLOYER_WORKSPACE_SCHEMA_STATEMENTS,
  JOB_SCHEMA_STATEMENTS,
} from '../db/schema.js';
import { AdminOperationsService } from '../lib/application/admin-operations-service.js';
import { OperationalError } from '../lib/application/errors.js';
import type { AuthenticatedPrincipal } from '../lib/domain/access-control.js';
import { D1AdminOperationsStore } from '../lib/infrastructure/d1-admin-operations-store.js';
import { D1EmployerWorkspaceStore } from '../lib/infrastructure/d1-employer-workspace-store.js';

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

const now = '2026-08-28T13:00:00.000Z';

function staffPrincipal(role: 'admin' | 'moderator' | 'support'): AuthenticatedPrincipal {
  return { userId: `staff-${role}`, accountStatus: 'active', accountRoles: [], staffRoles: [role], organizationMemberships: [] };
}

function setup() {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec('PRAGMA foreign_keys = ON');
  sqlite.exec([
    ...JOB_SCHEMA_STATEMENTS,
    ...APPLICATION_SCHEMA_STATEMENTS,
    ...EMPLOYER_WORKSPACE_SCHEMA_STATEMENTS,
    ...ADMIN_OPERATIONS_SCHEMA_STATEMENTS,
  ].join(';\n'));
  const insertUser = sqlite.prepare(
    `INSERT INTO app_users (id, mobile_e164, account_status, account_roles_json, created_at, updated_at)
     VALUES (?, ?, 'active', ?, ?, ?)`,
  );
  insertUser.run('staff-admin', '+989120000001', '[]', now, now);
  insertUser.run('staff-moderator', '+989120000002', '[]', now, now);
  insertUser.run('staff-support', '+989120000003', '[]', now, now);
  insertUser.run('employer-1', '+989120000004', '["employer"]', now, now);
  sqlite.prepare(
    `INSERT INTO app_staff_assignments (user_id, staff_role, granted_at) VALUES (?, ?, ?)`,
  ).run('staff-admin', 'admin', now);
  sqlite.prepare(
    `INSERT INTO app_staff_assignments (user_id, staff_role, granted_at) VALUES (?, ?, ?)`,
  ).run('staff-moderator', 'moderator', now);
  sqlite.prepare(
    `INSERT INTO public_organizations (id, public_name, verification_status, created_at, updated_at)
     VALUES ('org-1', 'درمانگاه سپیدار', 'pending', ?, ?)`,
  ).run(now, now);
  sqlite.prepare(
    `INSERT INTO public_organization_profiles (organization_id, organization_type, introduction)
     VALUES ('org-1', 'clinic', 'مرکز خصوصی')`,
  ).run();
  sqlite.prepare(
    `INSERT INTO public_organization_branches
      (id, organization_id, public_name, city_name, district, is_primary, status)
     VALUES ('branch-1', 'org-1', 'شعبه مرکزی', 'تهران', 'پاسداران', 1, 'active')`,
  ).run();
  sqlite.prepare(
    `INSERT INTO organization_branch_private
      (branch_id, organization_id, city_id, address_private, updated_at)
     VALUES ('branch-1', 'org-1', 'tehran', 'نشانی خصوصی', ?)`,
  ).run(now);
  sqlite.prepare(
    `INSERT INTO app_organization_memberships
      (id, organization_id, user_id, member_role, member_status, invited_at, joined_at)
     VALUES ('membership-1', 'org-1', 'employer-1', 'owner', 'active', ?, ?)`,
  ).run(now, now);
  sqlite.prepare(
    `INSERT INTO public_job_locations
      (id, organization_id, city_id, city_name, district, show_approximate_location)
     VALUES ('location-1', 'org-1', 'tehran', 'تهران', 'پاسداران', 0)`,
  ).run();
  sqlite.prepare(
    `INSERT INTO public_jobs
      (id, organization_id, location_id, title, category, schedule_text, salary_text,
       available_from_text, description, requirements_json, status, published_at,
       expires_at, created_at, updated_at)
     VALUES ('job-1', 'org-1', 'location-1', 'پرستار ICU', 'پرستار', 'تمام‌وقت · چرخشی',
       '۲۸ تا ۳۴ میلیون تومان', 'در اولین فرصت', 'شرح آگهی', '[]',
       'published_pending_review', ?, '2026-09-27T13:00:00.000Z', ?, ?)`,
  ).run(now, now, now);
  const database = createAdapter(sqlite);
  let sequence = 0;
  const service = new AdminOperationsService({
    repository: new D1AdminOperationsStore(database),
    ids: { create(scope) { sequence += 1; return `${scope}-${sequence}`; } },
  });
  return { sqlite, database, service };
}

test('admin workspace is filtered by staff capability and support cannot enter unrelated queues', async () => {
  const state = setup();
  const admin = await state.service.read(staffPrincipal('admin'));
  assert.equal(admin.jobs.length, 1);
  assert.equal(admin.organizations.length, 1);
  assert.equal(admin.entitlementOrganizations.length, 1);
  const moderator = await state.service.read(staffPrincipal('moderator'));
  assert.equal(moderator.jobs.length, 1);
  assert.equal(moderator.entitlements.length, 0);
  assert.equal(moderator.entitlementOrganizations.length, 0);
  assert.equal(moderator.capabilities.canReviewCredentials, true);
  assert.equal(moderator.capabilities.canReviewMarketplace, true);
  const support = await state.service.read(staffPrincipal('support'));
  assert.equal(support.jobs.length, 0);
  assert.equal(support.organizations.length, 0);
  assert.equal(support.entitlements.length, 0);
  assert.equal(support.audit.length, 0);
  assert.equal(support.capabilities.canResolveAbuseReports, true);
  assert.equal(support.capabilities.canReviewCredentials, false);
  assert.equal(support.capabilities.canReviewMarketplace, false);
  state.sqlite.close();
});

test('moderator approves a pending job and writes one durable audit event', async () => {
  const state = setup();
  const result = await state.service.moderateJob(staffPrincipal('moderator'), 'job-1', {
    action: 'approve', reason: 'شرایط آگهی و حقوق ساختاریافته بررسی و تأیید شد.', expectedUpdatedAt: now,
  }, '2026-08-28T13:05:00.000Z');
  assert.equal(result.jobs.length, 0);
  const job = state.sqlite.prepare(`SELECT status FROM public_jobs WHERE id = 'job-1'`).get() as { status: string };
  assert.equal(job.status, 'active_verified');
  const audit = state.sqlite.prepare(`SELECT action, entity_type FROM admin_audit_logs`).get() as { action: string; entity_type: string };
  assert.equal(audit.action, 'تأیید آگهی');
  assert.equal(audit.entity_type, 'job');
  state.sqlite.close();
});

test('stale moderation is rejected without creating an orphan audit event', async () => {
  const state = setup();
  state.sqlite.prepare(`UPDATE public_jobs SET updated_at = '2026-08-28T13:01:00.000Z' WHERE id = 'job-1'`).run();
  await assert.rejects(
    () => state.service.moderateJob(staffPrincipal('moderator'), 'job-1', {
      action: 'reject', reason: 'اطلاعات آگهی با شرایط حرفه‌ای اعلام‌شده سازگار نیست.', expectedUpdatedAt: now,
    }, '2026-08-28T13:05:00.000Z'),
    (error: unknown) => error instanceof OperationalError && error.code === 'conflict',
  );
  const count = state.sqlite.prepare(`SELECT COUNT(*) AS count FROM admin_audit_logs`).get() as { count: number };
  assert.equal(count.count, 0);
  state.sqlite.close();
});

test('organization moderation changes verification state and records the required reason', async () => {
  const state = setup();
  const result = await state.service.moderateOrganization(staffPrincipal('moderator'), 'org-1', {
    action: 'request_changes', reason: 'نوع مرکز با مدرک ارائه‌شده هم‌خوان نیست و باید اصلاح شود.', expectedUpdatedAt: now,
  }, '2026-08-28T13:06:00.000Z');
  assert.equal(result.organizations[0]?.verificationStatus, 'needs_correction');
  const audit = state.sqlite.prepare(`SELECT reason FROM admin_audit_logs`).get() as { reason: string };
  assert.match(audit.reason, /نوع مرکز/);
  state.sqlite.close();
});

test('only admin grants and revokes entitlements and employer quota excludes revoked grants', async () => {
  const state = setup();
  await assert.rejects(
    () => state.service.grantEntitlement(staffPrincipal('moderator'), 'org-1', {
      type: 'active_job_slot', quantity: 2, reason: 'اعطای آزمایشی سهمیه برای پایلوت مرکز منتخب.',
    }, now),
    (error: unknown) => error instanceof OperationalError && error.code === 'forbidden',
  );
  const granted = await state.service.grantEntitlement(staffPrincipal('admin'), 'org-1', {
    type: 'active_job_slot', quantity: 2, endsAt: '2026-09-28T13:00:00.000Z', reason: 'اعطای دستی دو جایگاه برای پایلوت مرکز منتخب.',
  }, now);
  const entitlement = granted.entitlements[0]!;
  assert.equal(entitlement.quantity, 2);
  const employerStore = new D1EmployerWorkspaceStore(state.database);
  const before = await employerStore.readWorkspace('org-1', '2026-08-28T13:10:00.000Z');
  assert.equal(before?.quota.bonusActiveSlots, 2);
  await state.service.revokeEntitlement(staffPrincipal('admin'), 'org-1', entitlement.id, {
    reason: 'پایلوت مرکز متوقف شد و سهمیه اضافه باید لغو شود.',
  }, '2026-08-28T13:15:00.000Z');
  const after = await employerStore.readWorkspace('org-1', '2026-08-28T13:16:00.000Z');
  assert.equal(after?.quota.bonusActiveSlots, 0);
  const auditCount = state.sqlite.prepare(`SELECT COUNT(*) AS count FROM admin_audit_logs`).get() as { count: number };
  assert.equal(auditCount.count, 2);
  state.sqlite.close();
});

test('moderation reason, quantity, and entitlement dates are validated before persistence', async () => {
  const state = setup();
  await assert.rejects(() => state.service.moderateJob(staffPrincipal('admin'), 'job-1', {
    action: 'approve', reason: 'کوتاه', expectedUpdatedAt: now,
  }, now), /۸ تا ۵۰۰/);
  await assert.rejects(() => state.service.grantEntitlement(staffPrincipal('admin'), 'org-1', {
    type: 'active_job_slot', quantity: 0, reason: 'دلیل معتبر برای سهمیه نامعتبر ثبت شده است.',
  }, now), /۱ تا ۱۰۰/);
  await assert.rejects(() => state.service.grantEntitlement(staffPrincipal('admin'), 'org-1', {
    type: 'active_job_slot', quantity: 1, startsAt: '2026-09-01T00:00:00.000Z', endsAt: '2026-08-31T00:00:00.000Z', reason: 'دلیل معتبر برای بازه زمانی نامعتبر ثبت شده است.',
  }, now), /پس از شروع/);
  state.sqlite.close();
});

test('admin operations migration is idempotent and creates audit indexes', () => {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec('PRAGMA foreign_keys = ON');
  sqlite.exec([...JOB_SCHEMA_STATEMENTS, ...APPLICATION_SCHEMA_STATEMENTS, ...EMPLOYER_WORKSPACE_SCHEMA_STATEMENTS].join(';\n'));
  const migration = readFileSync(join(process.cwd(), '.openai/drizzle/0012_admin_operations.sql'), 'utf8');
  sqlite.exec(migration);
  sqlite.exec(migration);
  const tables = sqlite.prepare(
    `SELECT name FROM sqlite_schema WHERE type = 'table' AND name IN
      ('admin_job_moderation', 'organization_entitlement_revocations', 'admin_audit_logs') ORDER BY name`,
  ).all() as Array<{ name: string }>;
  assert.equal(tables.length, 3);
  const plan = sqlite.prepare(
    `EXPLAIN QUERY PLAN SELECT * FROM admin_audit_logs ORDER BY occurred_at DESC, id DESC LIMIT 100`,
  ).all() as Array<{ detail: string }>;
  assert.match(plan.map((item) => item.detail).join(' '), /idx_admin_audit_logs_time/);
  sqlite.close();
});
