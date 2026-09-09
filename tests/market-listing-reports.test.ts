import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import test from 'node:test';
import {
  APPLICATION_SCHEMA_STATEMENTS,
  JOB_SCHEMA_STATEMENTS,
  MARKET_LISTING_REPORT_SCHEMA_STATEMENTS,
  MARKET_SCHEMA_STATEMENTS,
} from '../db/schema.js';
import { OperationalError } from '../lib/application/errors.js';
import { MarketListingReportService } from '../lib/application/market-listing-report-service.js';
import type { AuthenticatedPrincipal } from '../lib/domain/access-control.js';
import { D1MarketListingReportStore } from '../lib/infrastructure/d1-market-listing-report-store.js';

class Statement {
  constructor(private readonly sqlite: DatabaseSync, private readonly sql: string, private readonly values: SQLInputValue[] = []) {}
  bind(...values: SQLInputValue[]) { return new Statement(this.sqlite, this.sql, values); }
  async first<T>() { return (this.sqlite.prepare(this.sql).get(...this.values) as T | undefined) ?? null; }
  async all<T>() { return { results: this.sqlite.prepare(this.sql).all(...this.values) as T[], success: true, meta: { changes: 0 } }; }
  async run() { const result = this.sqlite.prepare(this.sql).run(...this.values); return { results: [], success: true, meta: { changes: Number(result.changes) } }; }
  execute() { return Number(this.sqlite.prepare(this.sql).run(...this.values).changes); }
}

function adapter(sqlite: DatabaseSync): D1Database {
  return {
    prepare: (sql: string) => new Statement(sqlite, sql),
    batch: async (statements: Statement[]) => {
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

const now = '2026-08-30T08:00:00.000Z';
const owner: AuthenticatedPrincipal = { userId: 'owner-1', accountStatus: 'active', accountRoles: ['employer'], staffRoles: [], organizationMemberships: [] };
const reporter: AuthenticatedPrincipal = { userId: 'reporter-1', accountStatus: 'active', accountRoles: ['candidate'], staffRoles: [], organizationMemberships: [] };
const secondReporter: AuthenticatedPrincipal = { userId: 'reporter-2', accountStatus: 'active', accountRoles: ['employer'], staffRoles: [], organizationMemberships: [] };
const support: AuthenticatedPrincipal = { userId: 'support-1', accountStatus: 'active', accountRoles: [], staffRoles: ['support'], organizationMemberships: [] };

function setup() {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec('PRAGMA foreign_keys = ON');
  sqlite.exec([...JOB_SCHEMA_STATEMENTS, ...APPLICATION_SCHEMA_STATEMENTS, ...MARKET_SCHEMA_STATEMENTS, ...MARKET_LISTING_REPORT_SCHEMA_STATEMENTS].join(';\n'));
  const insertUser = sqlite.prepare(`INSERT INTO app_users (id, mobile_e164, account_status, account_roles_json, created_at, updated_at) VALUES (?, ?, 'active', ?, ?, ?)`);
  insertUser.run('owner-1', '+989120000061', '["employer"]', now, now);
  insertUser.run('reporter-1', '+989120000062', '["candidate"]', now, now);
  insertUser.run('reporter-2', '+989120000063', '["employer"]', now, now);
  insertUser.run('support-1', '+989120000064', '[]', now, now);
  sqlite.prepare(`INSERT INTO market_listings
    (id, kind, owner_user_id, title, category, seller_type, city_id, city_name, district, description, price_mode, status,
     show_approximate_location, created_at, updated_at, published_at)
    VALUES ('listing-1','equipment','owner-1','مانیتور علائم حیاتی سالم','تجهیزات بیمارستانی','مرکز درمانی','tehran','تهران','ونک',
      'دستگاه برای بازدید حضوری آماده است.','negotiable','active_verified',0,?,?,?)`).run(now, now, now);
  sqlite.prepare(`INSERT INTO public_listing_count_snapshots
    (city_id, city_name, province_name, latitude, longitude, jobs_count, equipment_count, spaces_count, source, updated_at)
    VALUES ('tehran','تهران','استان تهران',35.72,51.33,0,1,0,'live',?)`).run(now);
  let sequence = 0;
  const service = new MarketListingReportService({
    repository: new D1MarketListingReportStore(adapter(sqlite)),
    ids: { create(scope) { sequence += 1; return `${scope}-${sequence}`; } },
  });
  return { sqlite, service };
}

test('market listing report validates ownership, listing kind, and one open report per reporter', async () => {
  const state = setup();
  const receipt = await state.service.create(reporter, 'listing-1', {
    reasonCode: 'unsafe_equipment',
    details: 'دستگاه هنگام بازدید خاموش شد و سابقه سرویس ارائه نشد.',
  }, now);
  assert.equal(receipt.status, 'open');
  await assert.rejects(
    () => state.service.create(owner, 'listing-1', { reasonCode: 'misleading_information' }, now),
    (error: unknown) => error instanceof OperationalError && error.code === 'validation_error',
  );
  await assert.rejects(
    () => state.service.create(secondReporter, 'listing-1', { reasonCode: 'space_use_or_license' }, now),
    (error: unknown) => error instanceof OperationalError && error.code === 'validation_error',
  );
  await assert.rejects(
    () => state.service.create(reporter, 'listing-1', { reasonCode: 'other' }, now),
    (error: unknown) => error instanceof OperationalError && error.code === 'conflict',
  );
  state.sqlite.close();
});

test('support queue is privacy-minimized and hide action is durable, counted, and optimistic', async () => {
  const state = setup();
  const receipt = await state.service.create(reporter, 'listing-1', {
    reasonCode: 'payment_request',
    details: 'پیش از بازدید درخواست پرداخت خارج از سایت شد.',
  }, now);
  const queue = await state.service.list(support);
  assert.equal(queue.reports[0]?.priority, 'urgent');
  assert.equal(JSON.stringify(queue).includes('+989'), false);
  assert.equal(JSON.stringify(queue).includes('public_latitude'), false);
  assert.equal(JSON.stringify(queue).includes('conversation'), false);
  const report = queue.reports[0]!;
  const afterHide = await state.service.resolve(support, receipt.id, {
    action: 'hide_listing',
    reason: 'درخواست پرداخت مشکوک بررسی شد و آگهی باید فوراً مخفی شود.',
    expectedUpdatedAt: report.updatedAt,
  }, '2026-08-30T08:05:00.000Z');
  assert.equal(afterHide.reports.length, 0);
  const listing = state.sqlite.prepare(`SELECT status FROM market_listings WHERE id = 'listing-1'`).get() as { status: string };
  assert.equal(listing.status, 'removed');
  const count = state.sqlite.prepare(`SELECT equipment_count FROM public_listing_count_snapshots WHERE city_id = 'tehran'`).get() as { equipment_count: number };
  assert.equal(count.equipment_count, 0);
  const actionCount = state.sqlite.prepare(`SELECT COUNT(*) AS count FROM market_listing_report_actions`).get() as { count: number };
  const moderationCount = state.sqlite.prepare(`SELECT COUNT(*) AS count FROM market_moderation_events WHERE action = 'hide'`).get() as { count: number };
  assert.equal(actionCount.count, 1);
  assert.equal(moderationCount.count, 1);
  await assert.rejects(
    () => state.service.resolve(support, receipt.id, {
      action: 'close', reason: 'این اقدام با نسخه قدیمی نباید ثبت شود.', expectedUpdatedAt: report.updatedAt,
    }, '2026-08-30T08:06:00.000Z'),
    (error: unknown) => error instanceof OperationalError && error.code === 'conflict',
  );
  assert.equal((state.sqlite.prepare(`SELECT COUNT(*) AS count FROM market_listing_report_actions`).get() as { count: number }).count, 1);
  state.sqlite.close();
});

test('migration 17 is idempotent and its open-report index serves the moderation queue', () => {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec([...JOB_SCHEMA_STATEMENTS, ...APPLICATION_SCHEMA_STATEMENTS, ...MARKET_SCHEMA_STATEMENTS].join(';\n'));
  const migration = readFileSync(join(process.cwd(), '.openai/drizzle/0017_market_listing_reports.sql'), 'utf8');
  sqlite.exec(migration);
  sqlite.exec(migration);
  const tables = sqlite.prepare(`SELECT name FROM sqlite_master WHERE type = 'table' AND name LIKE 'market_listing_report%'`).all() as Array<{ name: string }>;
  for (const name of ['market_listing_reports', 'market_listing_report_actions']) assert.equal(tables.some((item) => item.name === name), true);
  const plan = sqlite.prepare(`EXPLAIN QUERY PLAN SELECT id FROM market_listing_reports WHERE status = 'open' AND priority = 'high' ORDER BY created_at, id`).all() as Array<{ detail: string }>;
  assert.match(plan.map((item) => item.detail).join(' '), /idx_market_listing_reports_open_priority/);
  sqlite.close();
});
