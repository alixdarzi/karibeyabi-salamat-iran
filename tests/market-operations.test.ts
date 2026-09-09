import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import test from 'node:test';
import {
  APPLICATION_SCHEMA_STATEMENTS,
  JOB_SCHEMA_STATEMENTS,
  MARKET_SCHEMA_STATEMENTS,
  PRIVATE_DOWNLOAD_AND_CREDENTIAL_SCHEMA_STATEMENTS,
} from '../db/schema.js';
import { OperationalError } from '../lib/application/errors.js';
import { MarketOperationsService } from '../lib/application/market-operations-service.js';
import { PrivateDownloadService } from '../lib/application/private-download-service.js';
import type { CreateMarketListingBody } from '../lib/contracts/market-operations.js';
import type { AuthenticatedPrincipal } from '../lib/domain/access-control.js';
import { D1CredentialFileStore } from '../lib/infrastructure/d1-credential-file-store.js';
import { D1MarketOperationsStore } from '../lib/infrastructure/d1-market-operations-store.js';
import { findIranCityByName } from '../lib/reference/iran-locations.js';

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

const now = '2026-08-28T18:00:00.000Z';
const owner: AuthenticatedPrincipal = { userId: 'owner-1', accountStatus: 'active', accountRoles: ['candidate'], staffRoles: [], organizationMemberships: [] };
const moderator: AuthenticatedPrincipal = { userId: 'moderator-1', accountStatus: 'active', accountRoles: [], staffRoles: ['moderator'], organizationMemberships: [] };
const support: AuthenticatedPrincipal = { userId: 'support-1', accountStatus: 'active', accountRoles: [], staffRoles: ['support'], organizationMemberships: [] };

const equipmentBody: CreateMarketListingBody = {
  kind: 'equipment',
  title: 'دستگاه سونوگرافی پرتابل سالم',
  category: 'تصویربرداری',
  sellerType: 'فروشنده حقیقی',
  cityId: 'tehran',
  cityName: 'تهران',
  description: 'دستگاه سرویس‌شده و آماده بازدید حضوری است و سوابق آن ارائه می‌شود.',
  priceMode: 'fixed',
  priceText: '۱ میلیارد تومان',
  showApproximateLocation: false,
  imageFileIds: ['market-image-1'],
  documentFileIds: ['market-document-1'],
  equipment: { brand: 'Mindray', model: 'DP-50', condition: 'used', manufactureYear: 2021, serviceStatus: 'سرویس کامل' },
};

function setup() {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec('PRAGMA foreign_keys = ON');
  sqlite.exec([...JOB_SCHEMA_STATEMENTS, ...APPLICATION_SCHEMA_STATEMENTS, ...MARKET_SCHEMA_STATEMENTS, ...PRIVATE_DOWNLOAD_AND_CREDENTIAL_SCHEMA_STATEMENTS].join(';\n'));
  const insertUser = sqlite.prepare(
    `INSERT INTO app_users (id, mobile_e164, account_status, account_roles_json, created_at, updated_at)
     VALUES (?, ?, 'active', ?, ?, ?)`,
  );
  insertUser.run('owner-1', '+989120000031', '["candidate"]', now, now);
  insertUser.run('moderator-1', '+989120000032', '[]', now, now);
  insertUser.run('support-1', '+989120000033', '[]', now, now);
  const insertFile = sqlite.prepare(
    `INSERT INTO private_files
      (id, owner_user_id, purpose, object_key, original_filename, content_type,
       size_bytes, sha256, scan_status, created_at)
     VALUES (?, 'owner-1', ?, ?, ?, ?, 128, ?, 'clean', ?)`,
  );
  insertFile.run('market-image-1', 'market_listing_image', 'market_listing_image/owner-1/image-1', 'device.webp', 'image/webp', 'a'.repeat(64), now);
  insertFile.run('market-document-1', 'market_listing_document', 'market_listing_document/owner-1/document-1', 'service.pdf', 'application/pdf', 'b'.repeat(64), now);
  insertFile.run('market-image-2', 'market_listing_image', 'market_listing_image/owner-1/image-2', 'device-new.png', 'image/png', 'c'.repeat(64), now);
  sqlite.prepare(
    `INSERT INTO public_listing_count_snapshots
      (city_id, city_name, province_name, latitude, longitude, jobs_count, equipment_count, spaces_count, source, updated_at)
     VALUES ('tehran', 'تهران', 'استان تهران', 35.72, 51.33, 0, 0, 0, 'demo_seed', ?)`,
  ).run(now);
  const database = createAdapter(sqlite);
  const store = new D1MarketOperationsStore(database);
  let sequence = 0;
  const ids = { create(scope: string) { sequence += 1; return `${scope}-${sequence}`; } };
  const service = new MarketOperationsService({ repository: store, ids: ids as never });
  let tokenSequence = 0;
  const downloadService = new PrivateDownloadService({
    repository: new D1CredentialFileStore(database),
    ids: ids as never,
    tokens: { create: () => `market-download-secret-${++tokenSequence}`, async hash(value) { return `hash:${value}`; } },
  });
  return { sqlite, service, downloadService };
}

test('authenticated owner creates a durable pending equipment listing with clean private files', async () => {
  const state = setup();
  const workspace = await state.service.create(owner, equipmentBody, now);
  assert.equal(workspace.listings.length, 1);
  assert.equal(workspace.listings[0]?.status, 'pending_review');
  assert.equal(workspace.listings[0]?.imageCount, 1);
  assert.equal(workspace.listings[0]?.documentCount, 1);
  const queue = await state.service.readAdmin(moderator);
  assert.equal(queue.equipment.length, 1);
  assert.equal(queue.equipment[0]?.files.length, 2);
  const count = state.sqlite.prepare(`SELECT equipment_count, source FROM public_listing_count_snapshots WHERE city_id = 'tehran'`).get() as { equipment_count: number; source: string };
  assert.equal(count.equipment_count, 1);
  assert.equal(count.source, 'live');
  await assert.rejects(() => state.service.readAdmin(support), (error: unknown) => error instanceof OperationalError && error.code === 'forbidden');
  state.sqlite.close();
});

test('market submission accepts a nationally referenced city outside the original demo list', async () => {
  const state = setup();
  const ardabil = findIranCityByName('اردبیل');
  assert.ok(ardabil);
  const workspace = await state.service.create(owner, { ...equipmentBody, cityId: ardabil.id, cityName: ardabil.name }, now);
  assert.equal(workspace.listings[0]?.cityName, 'اردبیل');
  const listing = workspace.listings[0]!;
  await state.service.moderate(moderator, listing.id, {
    action: 'request_changes',
    reason: 'برای کنترل مسیر شهرهای بدون نقطه نقشه، تصویر تکمیلی لازم است.',
    expectedUpdatedAt: listing.updatedAt,
  }, '2026-08-28T18:01:00.000Z');
  assert.equal((await state.service.readMine(owner)).listings[0]?.status, 'needs_correction');
  state.sqlite.close();
});

test('market review is reasoned, optimistic, and correction resubmission preserves history', async () => {
  const state = setup();
  const created = await state.service.create(owner, equipmentBody, now);
  const listing = created.listings[0]!;
  const afterChanges = await state.service.moderate(moderator, listing.id, {
    action: 'request_changes',
    reason: 'تصویر پلاک دستگاه و توضیح کامل‌تری از سابقه سرویس لازم است.',
    expectedUpdatedAt: listing.updatedAt,
  }, '2026-08-28T18:01:00.000Z');
  assert.equal(afterChanges.equipment.length, 0);
  const needsCorrection = (await state.service.readMine(owner)).listings[0]!;
  assert.equal(needsCorrection.status, 'needs_correction');
  assert.match(needsCorrection.reviewReason ?? '', /پلاک دستگاه/);
  const countAfterReview = state.sqlite.prepare(`SELECT equipment_count FROM public_listing_count_snapshots WHERE city_id = 'tehran'`).get() as { equipment_count: number };
  assert.equal(countAfterReview.equipment_count, 0);
  await assert.rejects(
    () => state.service.moderate(moderator, listing.id, {
      action: 'approve', reason: 'اقدام قدیمی نباید ثبت شود.', expectedUpdatedAt: listing.updatedAt,
    }, '2026-08-28T18:01:00.000Z'),
    (error: unknown) => error instanceof OperationalError && error.code === 'conflict',
  );
  const resubmitted = await state.service.resubmit(owner, listing.id, {
    ...equipmentBody,
    imageFileIds: ['market-image-2'],
    expectedUpdatedAt: needsCorrection.updatedAt,
  }, '2026-08-28T18:02:00.000Z');
  assert.equal(resubmitted.listings[0]?.status, 'pending_review');
  assert.equal(resubmitted.listings[0]?.imageCount, 1);
  const events = state.sqlite.prepare(`SELECT action FROM market_moderation_events ORDER BY created_at`).all() as Array<{ action: string }>;
  assert.deepEqual(events.map((event) => event.action), ['request_changes']);
  const approved = await state.service.moderate(moderator, listing.id, {
    action: 'approve', reason: 'تصویر و سابقه سرویس اصلاح و برای انتشار تأیید شد.', expectedUpdatedAt: resubmitted.listings[0]!.updatedAt,
  }, '2026-08-28T18:03:00.000Z');
  assert.equal(approved.equipment.length, 0);
  assert.equal((await state.service.readMine(owner)).listings[0]?.status, 'active_verified');
  state.sqlite.close();
});

test('market private file download is limited to owner or reviewer while pending', async () => {
  const state = setup();
  await state.service.create(owner, equipmentBody, now);
  const queue = await state.service.readAdmin(moderator);
  const fileId = queue.equipment[0]!.files[0]!.id;
  assert.equal((await state.downloadService.createTicket(moderator, { resourceType: 'market_listing_file', resourceId: fileId }, now)).fileId, fileId);
  assert.equal((await state.downloadService.createTicket(owner, { resourceType: 'market_listing_file', resourceId: fileId }, now)).fileId, fileId);
  await assert.rejects(
    () => state.downloadService.createTicket(support, { resourceType: 'market_listing_file', resourceId: fileId }, now),
    (error: unknown) => error instanceof OperationalError && error.code === 'forbidden',
  );
  const listing = (await state.service.readMine(owner)).listings[0]!;
  await state.service.moderate(moderator, listing.id, {
    action: 'approve', reason: 'فایل و مشخصات دستگاه برای انتشار بررسی و تأیید شدند.', expectedUpdatedAt: listing.updatedAt,
  }, '2026-08-28T18:04:00.000Z');
  await assert.rejects(
    () => state.downloadService.createTicket(moderator, { resourceType: 'market_listing_file', resourceId: fileId }, '2026-08-28T18:05:00.000Z'),
    (error: unknown) => error instanceof OperationalError && error.code === 'forbidden',
  );
  state.sqlite.close();
});

test('market submission rejects foreign files and public coordinates on equipment', async () => {
  const state = setup();
  await assert.rejects(
    () => state.service.create(owner, { ...equipmentBody, showApproximateLocation: true, publicLatitude: 35.7, publicLongitude: 51.4 }, now),
    (error: unknown) => error instanceof OperationalError && error.code === 'validation_error',
  );
  state.sqlite.prepare(`UPDATE private_files SET owner_user_id = 'moderator-1' WHERE id = 'market-image-1'`).run();
  await assert.rejects(
    () => state.service.create(owner, equipmentBody, now),
    (error: unknown) => error instanceof OperationalError && error.code === 'file_rejected',
  );
  state.sqlite.close();
});

test('space submission keeps area strict while allowing an optional public district', async () => {
  const state = setup();
  const spaceBody: CreateMarketListingBody = {
    kind: 'space',
    title: 'اتاق مجهز در کلینیک پزشکی',
    category: 'اتاق مطب',
    sellerType: 'مالک مستقیم',
    cityId: 'tehran',
    cityName: 'تهران',
    district: 'یوسف‌آباد',
    description: 'اتاق روشن و مجهز برای فعالیت حرفه‌ای سلامت با امکان بازدید حضوری ارائه می‌شود.',
    priceMode: 'rent',
    priceText: 'ودیعه توافقی · ماهانه ۴۵ میلیون تومان',
    showApproximateLocation: true,
    publicLatitude: 35.72,
    publicLongitude: 51.4,
    imageFileIds: [],
    documentFileIds: [],
    space: { spaceType: 'اتاق مطب', transferType: 'rent', areaSquareMeters: 24, elevator: true, parking: false, accessible: true },
  };
  await assert.rejects(
    () => state.service.create(owner, { ...spaceBody, space: { ...spaceBody.space!, areaSquareMeters: undefined } } as unknown as CreateMarketListingBody, now),
    (error: unknown) => error instanceof OperationalError && error.code === 'validation_error',
  );
  await assert.rejects(
    () => state.service.create(owner, { ...spaceBody, space: { ...spaceBody.space!, elevator: 'false' } } as unknown as CreateMarketListingBody, now),
    (error: unknown) => error instanceof OperationalError && error.code === 'validation_error',
  );
  const workspace = await state.service.create(owner, { ...spaceBody, district: undefined }, now);
  assert.equal(workspace.listings[0]?.status, 'pending_review');
  state.sqlite.close();
});

test('migration 15 expands download contexts and adds concurrency markers', () => {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec(`
    PRAGMA foreign_keys = ON;
    CREATE TABLE app_users (id TEXT PRIMARY KEY);
    CREATE TABLE private_files (id TEXT PRIMARY KEY);
    CREATE TABLE market_listings (id TEXT PRIMARY KEY, owner_user_id TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT 'draft', updated_at TEXT NOT NULL DEFAULT '');
    CREATE TABLE private_download_tickets (
      id TEXT PRIMARY KEY, file_id TEXT NOT NULL REFERENCES private_files(id), viewer_user_id TEXT NOT NULL REFERENCES app_users(id),
      token_hash TEXT NOT NULL UNIQUE, resource_type TEXT NOT NULL CHECK (resource_type IN ('owned_resume','application_resume','credential_evidence')),
      resource_id TEXT NOT NULL, created_at TEXT NOT NULL, expires_at TEXT NOT NULL, consumed_at TEXT,
      creation_access_event_id TEXT NOT NULL, consumption_access_event_id TEXT
    );
    CREATE TABLE private_file_access_events (
      id TEXT PRIMARY KEY, file_id TEXT NOT NULL REFERENCES private_files(id), viewer_user_id TEXT NOT NULL REFERENCES app_users(id),
      action TEXT NOT NULL CHECK (action IN ('download_ticket_created','download_completed')),
      resource_type TEXT NOT NULL CHECK (resource_type IN ('owned_resume','application_resume','credential_evidence')),
      resource_id TEXT NOT NULL, occurred_at TEXT NOT NULL
    );
  `);
  sqlite.exec(readFileSync(join(process.cwd(), '.openai/drizzle/0015_operational_health_market.sql'), 'utf8'));
  const columns = sqlite.prepare(`PRAGMA table_info(market_listings)`).all() as Array<{ name: string }>;
  assert.equal(columns.some((column) => column.name === 'last_submission_action_id'), true);
  assert.equal(columns.some((column) => column.name === 'last_moderation_event_id'), true);
  sqlite.prepare(`INSERT INTO app_users (id) VALUES ('u')`).run();
  sqlite.prepare(`INSERT INTO private_files (id) VALUES ('f')`).run();
  assert.doesNotThrow(() => sqlite.prepare(
    `INSERT INTO private_download_tickets
      (id, file_id, viewer_user_id, token_hash, resource_type, resource_id, created_at, expires_at, creation_access_event_id)
     VALUES ('t','f','u','h','market_listing_file','f','2026-01-01','2026-01-02','e')`,
  ).run());
  sqlite.close();
});
