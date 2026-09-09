import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import test from 'node:test';
import {
  ABUSE_REPORT_SCHEMA_STATEMENTS,
  APPLICATION_SCHEMA_STATEMENTS,
  JOB_SCHEMA_STATEMENTS,
} from '../db/schema.js';
import { AbuseReportService } from '../lib/application/abuse-report-service.js';
import { OperationalError } from '../lib/application/errors.js';
import type { AuthenticatedPrincipal } from '../lib/domain/access-control.js';
import { D1AbuseReportStore } from '../lib/infrastructure/d1-abuse-report-store.js';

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

const now = '2026-08-28T15:00:00.000Z';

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
  sqlite.exec([...JOB_SCHEMA_STATEMENTS, ...APPLICATION_SCHEMA_STATEMENTS, ...ABUSE_REPORT_SCHEMA_STATEMENTS].join(';\n'));
  const insertUser = sqlite.prepare(
    `INSERT INTO app_users (id, mobile_e164, account_status, account_roles_json, created_at, updated_at)
     VALUES (?, ?, 'active', ?, ?, ?)`,
  );
  insertUser.run('candidate-1', '+989120000001', '["candidate"]', now, now);
  insertUser.run('employer-1', '+989120000002', '["employer"]', now, now);
  insertUser.run('candidate-2', '+989120000003', '["candidate"]', now, now);
  insertUser.run('staff-support', '+989120000004', '[]', now, now);
  insertUser.run('staff-moderator', '+989120000005', '[]', now, now);
  sqlite.prepare(
    `INSERT INTO public_organizations (id, public_name, verification_status, created_at, updated_at)
     VALUES ('org-1', 'درمانگاه سپیدار', 'verified', ?, ?)`,
  ).run(now, now);
  sqlite.prepare(
    `INSERT INTO public_job_locations (id, organization_id, city_id, city_name, district, show_approximate_location)
     VALUES ('location-1', 'org-1', 'tehran', 'تهران', 'پاسداران', 0)`,
  ).run();
  sqlite.prepare(
    `INSERT INTO public_jobs
      (id, organization_id, location_id, title, category, schedule_text, salary_text,
       available_from_text, description, requirements_json, status, published_at, created_at, updated_at)
     VALUES ('job-1', 'org-1', 'location-1', 'پرستار ICU', 'پرستار', 'تمام‌وقت',
             '۳۰ میلیون تومان', 'فوری', 'شرح آگهی', '[]', 'active_verified', ?, ?, ?)`,
  ).run(now, now, now);
  sqlite.prepare(
    `INSERT INTO app_organization_memberships
      (id, organization_id, user_id, member_role, member_status, invited_at, joined_at)
     VALUES ('membership-1', 'org-1', 'employer-1', 'owner', 'active', ?, ?)`,
  ).run(now, now);
  sqlite.prepare(
    `INSERT INTO private_files
      (id, owner_user_id, purpose, object_key, original_filename, content_type, size_bytes, sha256, scan_status, created_at)
     VALUES ('file-1', 'candidate-1', 'resume', 'resume/file-1', 'resume.pdf', 'application/pdf', 100, 'hash', 'clean', ?)`,
  ).run(now);
  sqlite.prepare(
    `INSERT INTO candidate_profiles (id, user_id, occupation_id, completion_percent, updated_at)
     VALUES ('profile-1', 'candidate-1', 'nurse', 100, ?)`,
  ).run(now);
  sqlite.prepare(
    `INSERT INTO resume_versions (id, candidate_profile_id, file_id, original_filename, created_at, is_current)
     VALUES ('resume-1', 'profile-1', 'file-1', 'resume.pdf', ?, 1)`,
  ).run(now);
  sqlite.prepare(
    `INSERT INTO applications
      (id, job_id, candidate_user_id, resume_version_id, profile_snapshot_json, status,
       hiring_confirmation, submitted_at, updated_at)
     VALUES ('application-1', 'job-1', 'candidate-1', 'resume-1', '{}', 'under_review', 'not_applicable', ?, ?)`,
  ).run(now, now);
  sqlite.prepare(
    `INSERT INTO application_conversations
      (id, application_id, organization_id, candidate_user_id, created_at)
     VALUES ('conversation-1', 'application-1', 'org-1', 'candidate-1', ?)`,
  ).run(now);
  sqlite.prepare(
    `INSERT INTO application_messages
      (id, conversation_id, sender_user_id, sender_role, body, created_at)
     VALUES ('message-employer', 'conversation-1', 'employer-1', 'employer', 'لطفاً مدرک نامرتبط را خارج از سامانه بفرستید.', ?),
            ('message-candidate', 'conversation-1', 'candidate-1', 'candidate', 'پیام کارجو برای تست', ?)`,
  ).run(now, now);
  const database = createAdapter(sqlite);
  let sequence = 0;
  const service = new AbuseReportService({
    repository: new D1AbuseReportStore(database),
    ids: { create(scope) { sequence += 1; return `${scope}-${sequence}`; } },
  });
  const candidate = principal({ userId: 'candidate-1', accountRoles: ['candidate'] });
  const employer = principal({
    userId: 'employer-1',
    accountRoles: ['employer'],
    organizationMemberships: [{ organizationId: 'org-1', role: 'owner', status: 'active' }],
  });
  const stranger = principal({ userId: 'candidate-2', accountRoles: ['candidate'] });
  const support = principal({ userId: 'staff-support', staffRoles: ['support'] });
  return { sqlite, service, candidate, employer, stranger, support };
}

test('only a conversation participant can report the other party exact message', async () => {
  const state = setup();
  const receipt = await state.service.create(state.candidate, {
    targetType: 'message',
    targetId: 'message-employer',
    reasonCode: 'unrelated_documents',
    details: 'مدرک خارج از شرایط آگهی درخواست شد.',
  }, now);
  assert.equal(receipt.status, 'open');
  const employerReceipt = await state.service.create(state.employer, {
    targetType: 'message',
    targetId: 'message-candidate',
    reasonCode: 'other',
    details: 'پیام طرف مقابل برای بررسی علامت‌گذاری شد.',
  }, now);
  assert.equal(employerReceipt.status, 'open');
  await assert.rejects(
    () => state.service.create(state.candidate, {
      targetType: 'message', targetId: 'message-candidate', reasonCode: 'other',
    }, now),
    (error: unknown) => error instanceof OperationalError && error.code === 'validation_error',
  );
  await assert.rejects(
    () => state.service.create(state.stranger, {
      targetType: 'message', targetId: 'message-employer', reasonCode: 'other',
    }, now),
    (error: unknown) => error instanceof OperationalError && error.code === 'forbidden',
  );
  state.sqlite.close();
});

test('support queue contains no message body and detail returns only the linked message while open', async () => {
  const state = setup();
  const receipt = await state.service.create(state.candidate, {
    targetType: 'message', targetId: 'message-employer', reasonCode: 'privacy_violation',
  }, now);
  const workspace = await state.service.list(state.support);
  assert.equal(workspace.reports.length, 1);
  assert.doesNotMatch(JSON.stringify(workspace), /مدرک نامرتبط/);
  const detail = await state.service.readDetail(state.support, receipt.id, '2026-08-28T15:01:00.000Z');
  assert.equal(detail.exactMessage?.id, 'message-employer');
  assert.match(detail.exactMessage?.body ?? '', /مدرک نامرتبط/);
  const access = state.sqlite.prepare(
    `SELECT action, actor_user_id FROM abuse_report_actions WHERE report_id = ?`,
  ).get(receipt.id) as { action: string; actor_user_id: string };
  assert.equal(access.action, 'view_message');
  assert.equal(access.actor_user_id, 'staff-support');
  state.sqlite.close();
});

test('closing a report removes message access and creates a durable reasoned action', async () => {
  const state = setup();
  const receipt = await state.service.create(state.candidate, {
    targetType: 'message', targetId: 'message-employer', reasonCode: 'harassment',
  }, now);
  const workspace = await state.service.resolve(state.support, receipt.id, {
    action: 'close',
    reason: 'پیام بررسی شد و تخلف قابل اثبات نبود؛ گزارش بسته شد.',
    expectedUpdatedAt: now,
  }, '2026-08-28T15:02:00.000Z');
  assert.equal(workspace.reports.length, 0);
  await assert.rejects(
    () => state.service.resolve(state.support, receipt.id, {
      action: 'close',
      reason: 'تلاش تکراری برای بستن همان گزارش نباید سابقه تازه بسازد.',
      expectedUpdatedAt: now,
    }, '2026-08-28T15:02:00.000Z'),
    (error: unknown) => error instanceof OperationalError && error.code === 'conflict',
  );
  const closed = await state.service.readDetail(state.support, receipt.id, '2026-08-28T15:03:00.000Z');
  assert.equal(closed.status, 'closed');
  assert.equal(closed.exactMessage, undefined);
  assert.equal(closed.actions[0]?.action, 'close');
  assert.equal(closed.actions.length, 1);
  state.sqlite.close();
});

test('duplicate open reports are rejected and stale resolution changes neither target nor audit', async () => {
  const state = setup();
  const receipt = await state.service.create(state.stranger, {
    targetType: 'job', targetId: 'job-1', reasonCode: 'misleading_information',
  }, now);
  await assert.rejects(
    () => state.service.create(state.stranger, {
      targetType: 'job', targetId: 'job-1', reasonCode: 'other',
    }, now),
    (error: unknown) => error instanceof OperationalError && error.code === 'conflict',
  );
  state.sqlite.prepare(`UPDATE abuse_reports SET updated_at = '2026-08-28T15:01:00.000Z' WHERE id = ?`).run(receipt.id);
  await assert.rejects(
    () => state.service.resolve(state.support, receipt.id, {
      action: 'hide_job', reason: 'آگهی گمراه‌کننده است و باید موقتاً مخفی شود.', expectedUpdatedAt: now,
    }, '2026-08-28T15:04:00.000Z'),
    (error: unknown) => error instanceof OperationalError && error.code === 'conflict',
  );
  const job = state.sqlite.prepare(`SELECT status FROM public_jobs WHERE id = 'job-1'`).get() as { status: string };
  assert.equal(job.status, 'active_verified');
  const actions = state.sqlite.prepare(`SELECT COUNT(*) AS count FROM abuse_report_actions`).get() as { count: number };
  assert.equal(actions.count, 0);
  state.sqlite.close();
});

test('report resolution can hide the linked job or suspend only its linked organization', async () => {
  const hideState = setup();
  const hiddenReport = await hideState.service.create(hideState.stranger, {
    targetType: 'job', targetId: 'job-1', reasonCode: 'impersonation',
  }, now);
  await hideState.service.resolve(hideState.support, hiddenReport.id, {
    action: 'hide_job', reason: 'هویت منتشرکننده با مرکز ثبت‌شده هم‌خوان نیست و آگهی مخفی شد.', expectedUpdatedAt: now,
  }, '2026-08-28T15:05:00.000Z');
  const hidden = hideState.sqlite.prepare(`SELECT status FROM public_jobs WHERE id = 'job-1'`).get() as { status: string };
  assert.equal(hidden.status, 'removed');
  hideState.sqlite.close();

  const suspendState = setup();
  const suspendedReport = await suspendState.service.create(suspendState.stranger, {
    targetType: 'job', targetId: 'job-1', reasonCode: 'payment_request',
  }, now);
  await suspendState.service.resolve(suspendState.support, suspendedReport.id, {
    action: 'suspend_organization', reason: 'درخواست وجه از کارجو نیازمند تعلیق فوری مرکز تا بررسی تکمیلی است.', expectedUpdatedAt: now,
  }, '2026-08-28T15:06:00.000Z');
  const suspended = suspendState.sqlite.prepare(`SELECT verification_status FROM public_organizations WHERE id = 'org-1'`).get() as { verification_status: string };
  assert.equal(suspended.verification_status, 'suspended');
  suspendState.sqlite.close();
});

test('abuse report migration is idempotent and indexes the open queue and duplicate guard', () => {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec('PRAGMA foreign_keys = ON');
  sqlite.exec([...JOB_SCHEMA_STATEMENTS, ...APPLICATION_SCHEMA_STATEMENTS].join(';\n'));
  const migration = readFileSync(join(process.cwd(), '.openai/drizzle/0013_abuse_reports.sql'), 'utf8');
  sqlite.exec(migration);
  sqlite.exec(migration);
  const tables = sqlite.prepare(
    `SELECT name FROM sqlite_schema WHERE type = 'table' AND name IN ('abuse_reports', 'abuse_report_actions') ORDER BY name`,
  ).all() as Array<{ name: string }>;
  assert.equal(tables.length, 2);
  const indexes = sqlite.prepare(
    `SELECT name FROM sqlite_schema WHERE type = 'index' AND name IN
      ('uq_abuse_reports_reporter_open_target', 'idx_abuse_reports_open_priority_time', 'idx_abuse_report_actions_report_time')`,
  ).all() as Array<{ name: string }>;
  assert.equal(indexes.length, 3);
  const plan = sqlite.prepare(
    `EXPLAIN QUERY PLAN SELECT * FROM abuse_reports
     WHERE reporter_user_id = ? AND target_type = ? AND target_id = ? AND status = 'open'`,
  ).all('candidate-1', 'job', 'job-1') as Array<{ detail: string }>;
  assert.match(plan.map((item) => item.detail).join(' '), /uq_abuse_reports_reporter_open_target/);
  sqlite.close();
});
