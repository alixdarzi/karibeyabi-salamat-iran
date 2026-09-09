import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import test from 'node:test';
import { APPLICATION_SCHEMA_STATEMENTS, JOB_SCHEMA_STATEMENTS, MARKET_CONVERSATION_SCHEMA_STATEMENTS, MARKET_SCHEMA_STATEMENTS } from '../db/schema.js';
import { MarketConversationService } from '../lib/application/market-conversation-service.js';
import { OperationalError } from '../lib/application/errors.js';
import type { AuthenticatedPrincipal } from '../lib/domain/access-control.js';
import { D1MarketConversationStore } from '../lib/infrastructure/d1-market-conversation-store.js';

class Statement {
  constructor(private readonly sqlite: DatabaseSync, private readonly sql: string, private readonly values: SQLInputValue[] = []) {}
  bind(...values: SQLInputValue[]) { return new Statement(this.sqlite, this.sql, values); }
  async first<T>() { return (this.sqlite.prepare(this.sql).get(...this.values) as T | undefined) ?? null; }
  async all<T>() { return { results: this.sqlite.prepare(this.sql).all(...this.values) as T[], success: true, meta: { changes: 0 } }; }
  async run() { const result = this.sqlite.prepare(this.sql).run(...this.values); return { results: [], success: true, meta: { changes: Number(result.changes) } }; }
  execute() { return Number(this.sqlite.prepare(this.sql).run(...this.values).changes); }
}

function adapter(sqlite: DatabaseSync): D1Database {
  return { prepare: (sql: string) => new Statement(sqlite, sql), batch: async (statements: Statement[]) => {
    sqlite.exec('BEGIN IMMEDIATE');
    try { const results = statements.map((statement) => ({ results: [], success: true, meta: { changes: statement.execute() } })); sqlite.exec('COMMIT'); return results; }
    catch (error) { sqlite.exec('ROLLBACK'); throw error; }
  } } as unknown as D1Database;
}

const now = '2026-08-28T20:00:00.000Z';
const interested: AuthenticatedPrincipal = { userId: 'interested-1', accountStatus: 'active', accountRoles: ['candidate'], staffRoles: [], organizationMemberships: [] };
const owner: AuthenticatedPrincipal = { userId: 'owner-1', accountStatus: 'active', accountRoles: ['employer'], staffRoles: [], organizationMemberships: [] };
const stranger: AuthenticatedPrincipal = { userId: 'stranger-1', accountStatus: 'active', accountRoles: ['candidate'], staffRoles: [], organizationMemberships: [] };
const support: AuthenticatedPrincipal = { userId: 'support-1', accountStatus: 'active', accountRoles: [], staffRoles: ['support'], organizationMemberships: [] };

function setup() {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec('PRAGMA foreign_keys = ON');
  sqlite.exec([...JOB_SCHEMA_STATEMENTS, ...APPLICATION_SCHEMA_STATEMENTS, ...MARKET_SCHEMA_STATEMENTS, ...MARKET_CONVERSATION_SCHEMA_STATEMENTS].join(';\n'));
  const insertUser = sqlite.prepare(`INSERT INTO app_users (id, mobile_e164, account_status, account_roles_json, created_at, updated_at) VALUES (?, ?, 'active', ?, ?, ?)`);
  insertUser.run('owner-1', '+989120000041', '["employer"]', now, now);
  insertUser.run('interested-1', '+989120000042', '["candidate"]', now, now);
  insertUser.run('stranger-1', '+989120000043', '["candidate"]', now, now);
  insertUser.run('support-1', '+989120000044', '[]', now, now);
  sqlite.prepare(`INSERT INTO market_listings
    (id, kind, owner_user_id, title, category, seller_type, city_id, city_name, description, price_mode, status, show_approximate_location, created_at, updated_at, published_at)
    VALUES ('listing-1','equipment','owner-1','مانیتور علائم حیاتی سالم','تجهیزات بیمارستانی','مرکز درمانی','tehran','تهران',
      'دستگاه برای بازدید حضوری و گفت‌وگوی مستقیم آماده است.','negotiable','active_verified',0,?,?,?)`).run(now, now, now);
  let sequence = 0;
  const service = new MarketConversationService({ repository: new D1MarketConversationStore(adapter(sqlite)), ids: { create(scope) { sequence += 1; return `${scope}-${sequence}`; } } });
  return { sqlite, service };
}

test('market conversation is unique per interested user and visible only to both participants', async () => {
  const state = setup();
  const started = await state.service.start(interested, 'listing-1', now);
  const again = await state.service.start(interested, 'listing-1', '2026-08-28T20:00:01.000Z');
  assert.equal(again.id, started.id);
  assert.equal((await state.service.list(owner)).conversations[0]?.participantRole, 'owner');
  assert.equal((await state.service.list(interested)).conversations[0]?.participantRole, 'interested');
  await assert.rejects(() => state.service.read(stranger, started.id, now), (error: unknown) => error instanceof OperationalError && error.code === 'forbidden');
  assert.equal(JSON.stringify(started).includes('+989'), false);
  state.sqlite.close();
});

test('participants exchange messages and removed listings become read-only', async () => {
  const state = setup();
  const conversation = await state.service.start(interested, 'listing-1', now);
  const first = await state.service.send(interested, conversation.id, 'سلام، دستگاه هنوز برای بازدید موجود است؟', '2026-08-28T20:01:00.000Z');
  assert.equal(first.messages.length, 1);
  const ownerView = await state.service.read(owner, conversation.id, '2026-08-28T20:02:00.000Z');
  assert.equal(ownerView.messages[0]?.readAt, '2026-08-28T20:02:00.000Z');
  const reply = await state.service.send(owner, conversation.id, 'بله، برای هماهنگی از همین گفت‌وگو ادامه می‌دهیم.', '2026-08-28T20:03:00.000Z');
  assert.equal(reply.messages[1]?.senderRole, 'owner');
  state.sqlite.prepare(`UPDATE market_listings SET status = 'removed' WHERE id = 'listing-1'`).run();
  await assert.rejects(() => state.service.send(interested, conversation.id, 'پیام تازه', '2026-08-28T20:04:00.000Z'), (error: unknown) => error instanceof OperationalError && error.code === 'conflict');
  assert.equal((await state.service.read(interested, conversation.id, '2026-08-28T20:05:00.000Z')).canSend, false);
  state.sqlite.close();
});

test('message report exposes only the linked message to support and records access and closure', async () => {
  const state = setup();
  const conversation = await state.service.start(interested, 'listing-1', now);
  const withMessage = await state.service.send(owner, conversation.id, 'برای رزرو باید پیش‌پرداخت خارج از سایت بدهید.', '2026-08-28T20:01:00.000Z');
  const messageId = withMessage.messages[0]!.id;
  const receipt = await state.service.reportMessage(interested, messageId, { reasonCode: 'payment_request', details: 'درخواست وجه پیش از بازدید' }, '2026-08-28T20:02:00.000Z');
  const queue = await state.service.listReports(support);
  assert.equal(queue.reports[0]?.priority, 'urgent');
  assert.equal(JSON.stringify(queue).includes('پیش‌پرداخت خارج'), false);
  const detail = await state.service.readReport(support, receipt.id, '2026-08-28T20:03:00.000Z');
  assert.match(detail.exactMessage.body, /پیش‌پرداخت/);
  const accesses = state.sqlite.prepare(`SELECT COUNT(*) AS count FROM market_message_report_actions WHERE action = 'view_message'`).get() as { count: number };
  assert.equal(accesses.count, 1);
  await assert.rejects(() => state.service.reportMessage(owner, messageId, { reasonCode: 'other' }, now), (error: unknown) => error instanceof OperationalError && error.code === 'validation_error');
  const closed = await state.service.closeReport(support, receipt.id, { action: 'close', reason: 'پیام بررسی شد و برای اقدام بعدی مستند گردید.', expectedUpdatedAt: detail.updatedAt }, '2026-08-28T20:04:00.000Z');
  assert.equal(closed.reports.length, 0);
  state.sqlite.close();
});

test('migration 16 creates conversation and message-report tables', () => {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec([...JOB_SCHEMA_STATEMENTS, ...APPLICATION_SCHEMA_STATEMENTS, ...MARKET_SCHEMA_STATEMENTS].join(';\n'));
  sqlite.exec(readFileSync(join(process.cwd(), '.openai/drizzle/0016_market_conversations.sql'), 'utf8'));
  const tables = sqlite.prepare(`SELECT name FROM sqlite_master WHERE type = 'table' AND name LIKE 'market_%'`).all() as Array<{ name: string }>;
  for (const name of ['market_conversations', 'market_messages', 'market_message_reports', 'market_message_report_actions']) assert.equal(tables.some((item) => item.name === name), true);
  sqlite.close();
});
