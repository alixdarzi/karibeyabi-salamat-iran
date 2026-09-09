import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import test from 'node:test';
import { APPLICATION_SCHEMA_STATEMENTS, EMPLOYER_WORKSPACE_SCHEMA_STATEMENTS, JOB_SCHEMA_STATEMENTS } from '../db/schema.js';
import { EmployerWorkspaceService } from '../lib/application/employer-workspace-service.js';
import { OperationalError } from '../lib/application/errors.js';
import type { CreateEmployerJobBody } from '../lib/contracts/employer-workspace.js';
import type { AuthenticatedPrincipal } from '../lib/domain/access-control.js';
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

const now = '2026-08-28T12:00:00.000Z';

function principal(userId: string, organizationId?: string, role: 'owner' | 'recruiter' = 'owner'): AuthenticatedPrincipal {
  return {
    userId,
    accountStatus: 'active',
    accountRoles: ['employer'],
    staffRoles: [],
    organizationMemberships: organizationId ? [{ organizationId, role, status: 'active' }] : [],
  };
}

function jobBody(overrides: Partial<CreateEmployerJobBody> = {}): CreateEmployerJobBody {
  return {
    mode: 'review', branchId: 'branch-1', title: 'استخدام پرستار بخش ICU', primaryOccupation: 'پرستار',
    alternativeOccupations: ['بهیار'], specialty: 'مراقبت‌های ویژه ICU', serviceLine: 'مراقبت ویژه',
    professionalRole: 'نیروی اجرایی', openings: 2, city: 'تهران', district: 'تهرانپارس',
    privateAddress: 'نشانی خصوصی مرکز', workplaceType: 'درمانگاه', employmentType: 'تمام‌وقت', shift: 'چرخشی',
    detailedSchedule: true, weekdays: ['شنبه', 'دوشنبه'], startTime: '08:00', endTime: '16:00',
    showApproximateLocation: true, publicLatitude: 35.73, publicLongitude: 51.53, degree: 'کارشناسی مرتبط',
    experience: 'حداقل ۲ سال', planStatus: 'پایان طرح یا معافیت', requiresLocationLicense: false, licenseArea: '',
    skills: 'ونتیلاتور، مانیتورینگ', responsibilities: 'مراقبت ایمن از بیماران بخش مراقبت ویژه و ثبت گزارش هر شیفت.',
    specialConditionsEnabled: false, genderPreference: 'بدون ترجیح', agePreference: '', specialConditionsReason: '',
    compensationBasis: 'بازه حقوق', minimumCompensation: '۲۸', maximumCompensation: '۳۴', percentage: '',
    settlementPeriod: 'ماهانه', compensationLabel: '۲۸ تا ۳۴ میلیون تومان', benefits: ['بیمه'],
    resumeRequired: true, credentialRequired: false,
    questions: [
      { prompt: 'آیا سابقه کار در ICU دارید؟', type: 'boolean', required: true },
      { prompt: 'چند سال سابقه مستقیم دارید؟', type: 'number', required: true, condition: { questionIndex: 0, operator: 'equals', value: true } },
    ],
    ...overrides,
  };
}

function setup() {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec('PRAGMA foreign_keys = ON');
  sqlite.exec([...JOB_SCHEMA_STATEMENTS, ...APPLICATION_SCHEMA_STATEMENTS, ...EMPLOYER_WORKSPACE_SCHEMA_STATEMENTS].join(';\n'));
  sqlite.prepare(
    `INSERT INTO app_users (id, mobile_e164, account_status, account_roles_json, created_at, updated_at)
     VALUES (?, ?, 'active', '["employer"]', ?, ?)`,
  ).run('user-1', '+989121234567', now, now);
  const store = new D1EmployerWorkspaceStore(createAdapter(sqlite));
  let sequence = 0;
  const service = new EmployerWorkspaceService({
    repository: store,
    ids: { create(scope) { sequence += 1; return `${scope}-${sequence}`; } },
  });
  return { sqlite, store, service };
}

test('employer creates one pending organization with an owner membership and private primary branch', async () => {
  const setupState = setup();
  const workspace = await setupState.service.createOrganization(principal('user-1'), {
    publicName: '  درمانگاه   سپیدار  ', type: 'clinic', introduction: 'مرکز درمانی خصوصی',
    primaryBranch: { publicName: 'شعبه مرکزی', cityId: 'tehran', cityName: 'تهران', district: 'پاسداران', addressPrivate: 'خیابان نمونه' },
  }, now);
  assert.equal(workspace.organization.publicName, 'درمانگاه سپیدار');
  assert.equal(workspace.organization.verificationStatus, 'pending');
  assert.equal(workspace.branches[0]?.addressPrivate, 'خیابان نمونه');
  const membership = setupState.sqlite.prepare(
    `SELECT member_role, member_status FROM app_organization_memberships WHERE organization_id = ?`,
  ).get(workspace.organization.id) as { member_role: string; member_status: string };
  assert.equal(membership.member_role, 'owner');
  assert.equal(membership.member_status, 'active');
  await assert.rejects(
    () => setupState.service.createOrganization(principal('user-1'), {
      publicName: 'مرکز دوم', type: 'clinic', primaryBranch: { publicName: 'اصلی', cityId: 'tehran', cityName: 'تهران' },
    }, now),
    (error: unknown) => error instanceof OperationalError && error.code === 'conflict',
  );
  setupState.sqlite.close();
});

test('workspace access is isolated to active organization members', async () => {
  const setupState = setup();
  const created = await setupState.service.createOrganization(principal('user-1'), {
    publicName: 'مرکز یک', type: 'clinic', primaryBranch: { publicName: 'اصلی', cityId: 'tehran', cityName: 'تهران' },
  }, now);
  await assert.rejects(
    () => setupState.service.read(principal('user-2'), created.organization.id, now),
    (error: unknown) => error instanceof OperationalError && error.code === 'forbidden',
  );
  const ownerView = await setupState.service.read(principal('user-1', created.organization.id), created.organization.id, now);
  assert.equal(ownerView.organization.id, created.organization.id);
  setupState.sqlite.close();
});

test('organization update uses optimistic concurrency and authorized recruiters may add a branch', async () => {
  const setupState = setup();
  const created = await setupState.service.createOrganization(principal('user-1'), {
    publicName: 'مرکز یک', type: 'clinic', primaryBranch: { publicName: 'اصلی', cityId: 'tehran', cityName: 'تهران' },
  }, now);
  const member = principal('user-1', created.organization.id, 'recruiter');
  const changedAt = '2026-08-28T12:05:00.000Z';
  const updated = await setupState.service.updateOrganization(member, created.organization.id, {
    publicName: 'مرکز درمانی یک', type: 'hospital', introduction: 'معرفی جدید', expectedUpdatedAt: created.organization.updatedAt,
  }, changedAt);
  assert.equal(updated.organization.type, 'hospital');
  await assert.rejects(
    () => setupState.service.updateOrganization(member, created.organization.id, {
      publicName: 'نام قدیمی', type: 'clinic', expectedUpdatedAt: created.organization.updatedAt,
    }, '2026-08-28T12:06:00.000Z'),
    (error: unknown) => error instanceof OperationalError && error.code === 'conflict',
  );
  const branch = await setupState.service.createBranch(member, created.organization.id, {
    publicName: 'شعبه ونک', cityId: 'tehran', cityName: 'تهران', district: 'ونک', addressPrivate: 'نشانی خصوصی ونک',
  }, '2026-08-28T12:07:00.000Z');
  assert.equal(branch.isPrimary, false);
  assert.equal(branch.addressPrivate, 'نشانی خصوصی ونک');
  setupState.sqlite.close();
});

test('published employer job persists structured detail, questions, location privacy, and quota usage', async () => {
  const setupState = setup();
  const created = await setupState.service.createOrganization(principal('user-1'), {
    publicName: 'مرکز یک', type: 'clinic', primaryBranch: { publicName: 'اصلی', cityId: 'tehran', cityName: 'تهران', district: 'پاسداران' },
  }, now);
  const owner = principal('user-1', created.organization.id);
  const branchId = created.branches[0]!.id;
  const job = await setupState.service.createJob(owner, created.organization.id, jobBody({ branchId }), now);
  assert.equal(job.status, 'published_pending_review');
  const workspace = await setupState.service.read(owner, created.organization.id, now);
  assert.equal(workspace.quota.usedActiveSlots, 1);
  assert.equal(workspace.quota.availableActiveSlots, 0);
  assert.equal((setupState.sqlite.prepare(`SELECT COUNT(*) AS count FROM job_questions WHERE job_id = ?`).get(job.id) as { count: number }).count, 2);
  const detail = setupState.sqlite.prepare(
    `SELECT branch_id, private_address_snapshot, schedule_json FROM employer_job_details WHERE job_id = ?`,
  ).get(job.id) as { branch_id: string; private_address_snapshot: string; schedule_json: string };
  assert.equal(detail.branch_id, branchId);
  assert.equal(detail.private_address_snapshot, 'نشانی خصوصی مرکز');
  assert.deepEqual(JSON.parse(detail.schedule_json), { detailed: true, weekdays: ['شنبه', 'دوشنبه'], startTime: '08:00', endTime: '16:00' });
  setupState.sqlite.close();
});

test('one free active slot blocks a second review job but still permits private drafts', async () => {
  const setupState = setup();
  const created = await setupState.service.createOrganization(principal('user-1'), {
    publicName: 'مرکز یک', type: 'clinic', primaryBranch: { publicName: 'اصلی', cityId: 'tehran', cityName: 'تهران' },
  }, now);
  const owner = principal('user-1', created.organization.id);
  const branchId = created.branches[0]!.id;
  await setupState.service.createJob(owner, created.organization.id, jobBody({ branchId }), now);
  await assert.rejects(
    () => setupState.service.createJob(owner, created.organization.id, jobBody({ branchId, title: 'آگهی دوم' }), '2026-08-28T12:01:00.000Z'),
    (error: unknown) => error instanceof OperationalError && error.code === 'conflict',
  );
  const draft = await setupState.service.createJob(owner, created.organization.id, jobBody({ branchId, mode: 'draft', title: 'پیش‌نویس دوم' }), '2026-08-28T12:02:00.000Z');
  assert.equal(draft.status, 'draft');
  setupState.sqlite.close();
});

test('closing a pending job releases quota and a stored draft can be published with optimistic versioning', async () => {
  const setupState = setup();
  const created = await setupState.service.createOrganization(principal('user-1'), {
    publicName: 'مرکز یک', type: 'clinic', primaryBranch: { publicName: 'اصلی', cityId: 'tehran', cityName: 'تهران' },
  }, now);
  const owner = principal('user-1', created.organization.id);
  const branchId = created.branches[0]!.id;
  const pending = await setupState.service.createJob(owner, created.organization.id, jobBody({ branchId }), now);
  const draft = await setupState.service.createJob(owner, created.organization.id, jobBody({ branchId, mode: 'draft', title: 'پیش‌نویس دوم' }), '2026-08-28T12:01:00.000Z');
  await setupState.service.transitionJob(owner, created.organization.id, pending.id, { action: 'close', expectedUpdatedAt: pending.updatedAt }, '2026-08-28T12:02:00.000Z');
  const published = await setupState.service.transitionJob(owner, created.organization.id, draft.id, { action: 'publish', expectedUpdatedAt: draft.updatedAt }, '2026-08-28T12:03:00.000Z');
  assert.equal(published.jobs.find((job) => job.id === draft.id)?.status, 'published_pending_review');
  assert.equal(published.quota.usedActiveSlots, 1);
  setupState.sqlite.close();
});

test('job validation rejects foreign branches, excess alternatives, and public coordinates outside Iran', async () => {
  const setupState = setup();
  const created = await setupState.service.createOrganization(principal('user-1'), {
    publicName: 'مرکز یک', type: 'clinic', primaryBranch: { publicName: 'اصلی', cityId: 'tehran', cityName: 'تهران' },
  }, now);
  const owner = principal('user-1', created.organization.id);
  await assert.rejects(() => setupState.service.createJob(owner, created.organization.id, jobBody({ branchId: 'foreign' }), now), /شعبه/);
  await assert.rejects(() => setupState.service.createJob(owner, created.organization.id, jobBody({
    branchId: created.branches[0]!.id,
    alternativeOccupations: ['۱', '۲', '۳', '۴', '۵'],
  }), now), /چهار حرفه/);
  await assert.rejects(() => setupState.service.createJob(owner, created.organization.id, jobBody({
    branchId: created.branches[0]!.id,
    publicLatitude: 10,
  }), now), /داخل ایران/);
  await assert.rejects(() => setupState.service.createJob(owner, created.organization.id, jobBody({
    branchId: created.branches[0]!.id,
    questions: [{ prompt: 'شرط نامعتبر دارد؟', type: 'boolean', required: false, condition: { questionIndex: 0, operator: 'equals', value: true } }],
  }), now), /پرسش‌های قبلی/);
  setupState.sqlite.close();
});

test('employer workspace migration is idempotent and creates indexed private tables', () => {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec('PRAGMA foreign_keys = ON');
  sqlite.exec([...JOB_SCHEMA_STATEMENTS, ...APPLICATION_SCHEMA_STATEMENTS].join(';\n'));
  const migration = readFileSync(join(process.cwd(), '.openai/drizzle/0011_employer_workspace_writes.sql'), 'utf8');
  sqlite.exec(migration);
  sqlite.exec(migration);
  const tables = sqlite.prepare(
    `SELECT name FROM sqlite_schema WHERE type = 'table' AND name IN
      ('organization_branch_private', 'employer_job_details', 'organization_entitlements') ORDER BY name`,
  ).all() as Array<{ name: string }>;
  assert.equal(tables.length, 3);
  const plan = sqlite.prepare(
    `EXPLAIN QUERY PLAN SELECT * FROM employer_job_details WHERE branch_id = ? ORDER BY updated_at DESC`,
  ).all('branch-1') as Array<{ detail: string }>;
  assert.match(plan.map((item) => item.detail).join(' '), /idx_employer_job_details_branch/);
  sqlite.close();
});
