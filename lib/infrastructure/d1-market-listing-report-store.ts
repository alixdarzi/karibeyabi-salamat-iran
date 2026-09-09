import { MARKET_LISTING_REPORT_SCHEMA_STATEMENTS } from '../../db/schema.js';
import type { MarketListingReportRepository, ReportableMarketListingTarget } from '../application/market-listing-report-service.js';
import type { MarketListingReportQueueItem } from '../contracts/market-listing-reports.js';
import { ensureMarketOperationsPersistence } from './d1-market-operations-store.js';

type TargetRow = {
  listing_id: string;
  listing_kind: 'equipment' | 'space';
  owner_user_id: string;
  listing_title: string;
};

type ReportRow = {
  id: string;
  listing_id: string;
  listing_title: string;
  listing_kind: 'equipment' | 'space';
  seller_name: string;
  city_name: string;
  district: string | null;
  reporter_user_id: string;
  reason_code: MarketListingReportQueueItem['reasonCode'];
  details: string | null;
  priority: MarketListingReportQueueItem['priority'];
  status: MarketListingReportQueueItem['status'];
  created_at: string;
  updated_at: string;
};

const readyDatabases = new WeakSet<object>();

export async function ensureMarketListingReportPersistence(database: D1Database): Promise<void> {
  const key = database as unknown as object;
  if (readyDatabases.has(key)) return;
  await ensureMarketOperationsPersistence(database);
  await database.batch(MARKET_LISTING_REPORT_SCHEMA_STATEMENTS.map((statement) => database.prepare(statement)));
  readyDatabases.add(key);
}

function mapReport(row: ReportRow): MarketListingReportQueueItem {
  return {
    id: row.id,
    listingId: row.listing_id,
    listingTitle: row.listing_title,
    listingKind: row.listing_kind,
    sellerName: row.seller_name,
    cityName: row.city_name,
    ...(row.district ? { district: row.district } : {}),
    reporterUserId: row.reporter_user_id,
    reasonCode: row.reason_code,
    ...(row.details ? { details: row.details } : {}),
    priority: row.priority,
    status: row.status,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

const REPORT_SELECT = `SELECT r.id, r.listing_id, l.title AS listing_title, l.kind AS listing_kind,
  l.seller_type AS seller_name, l.city_name, l.district, r.reporter_user_id,
  r.reason_code, r.details, r.priority, r.status, r.created_at, r.updated_at
  FROM market_listing_reports r JOIN market_listings l ON l.id = r.listing_id`;

export class D1MarketListingReportStore implements MarketListingReportRepository {
  constructor(private readonly database: D1Database) {}

  async findTarget(listingId: string): Promise<ReportableMarketListingTarget | null> {
    const row = await this.database.prepare(
      `SELECT id AS listing_id, kind AS listing_kind, owner_user_id, title AS listing_title
       FROM market_listings WHERE id = ? AND status IN ('pending_review', 'active_verified')`,
    ).bind(listingId).first<TargetRow>();
    return row ? { listingId: row.listing_id, listingKind: row.listing_kind, ownerUserId: row.owner_user_id, listingTitle: row.listing_title } : null;
  }

  async create(input: Parameters<MarketListingReportRepository['create']>[0]): Promise<boolean> {
    const result = await this.database.prepare(
      `INSERT OR IGNORE INTO market_listing_reports
        (id, listing_id, reporter_user_id, reason_code, details, priority, status, created_at, updated_at)
       SELECT ?, l.id, ?, ?, ?, ?, 'open', ?, ?
       FROM market_listings l JOIN app_users reporter ON reporter.id = ?
       WHERE l.id = ? AND l.owner_user_id <> ? AND l.status IN ('pending_review', 'active_verified')
         AND reporter.account_status = 'active'`,
    ).bind(input.id, input.reporterUserId, input.reasonCode, input.details ?? null, input.priority, input.now, input.now, input.reporterUserId, input.listingId, input.reporterUserId).run();
    return Number(result.meta.changes ?? 0) === 1;
  }

  async listOpen(): Promise<MarketListingReportQueueItem[]> {
    const result = await this.database.prepare(
      `${REPORT_SELECT} WHERE r.status = 'open'
       ORDER BY CASE r.priority WHEN 'urgent' THEN 0 WHEN 'high' THEN 1 ELSE 2 END,
                r.created_at, r.id LIMIT 100`,
    ).all<ReportRow>();
    return (result.results ?? []).map(mapReport);
  }

  async resolve(input: Parameters<MarketListingReportRepository['resolve']>[0]): Promise<boolean> {
    const statements: D1PreparedStatement[] = [
      this.database.prepare(
        `UPDATE market_listing_reports
         SET status = 'closed', resolved_at = ?, updated_at = ?, resolution_action_id = ?
         WHERE id = ? AND status = 'open' AND updated_at = ?
           AND (? = 'close' OR EXISTS (
             SELECT 1 FROM market_listings l
             WHERE l.id = market_listing_reports.listing_id
               AND l.status IN ('pending_review', 'active_verified')
           ))`,
      ).bind(input.now, input.now, input.actionId, input.reportId, input.expectedUpdatedAt, input.action),
    ];

    if (input.action === 'hide_listing') {
      statements.push(
        this.database.prepare(
          `UPDATE market_listings SET status = 'removed', updated_at = ?, last_moderation_event_id = ?
           WHERE id = (SELECT listing_id FROM market_listing_reports WHERE id = ?)
             AND status IN ('pending_review', 'active_verified')
             AND EXISTS (SELECT 1 FROM market_listing_reports WHERE id = ? AND status = 'closed' AND resolution_action_id = ?)`,
        ).bind(input.now, input.moderationEventId, input.reportId, input.reportId, input.actionId),
        this.database.prepare(
          `INSERT INTO market_moderation_events (id, listing_id, actor_user_id, action, reason, created_at)
           SELECT ?, id, ?, 'hide', ?, ? FROM market_listings
           WHERE id = (SELECT listing_id FROM market_listing_reports WHERE id = ?)
             AND status = 'removed' AND last_moderation_event_id = ?`,
        ).bind(input.moderationEventId, input.actorUserId, input.reason, input.now, input.reportId, input.moderationEventId),
        this.database.prepare(
          `UPDATE public_listing_count_snapshots
           SET equipment_count = MAX(0, equipment_count + CASE WHEN (SELECT kind FROM market_listings WHERE id = (SELECT listing_id FROM market_listing_reports WHERE id = ?)) = 'equipment' THEN -1 ELSE 0 END),
               spaces_count = MAX(0, spaces_count + CASE WHEN (SELECT kind FROM market_listings WHERE id = (SELECT listing_id FROM market_listing_reports WHERE id = ?)) = 'space' THEN -1 ELSE 0 END),
               source = 'live', updated_at = ?
           WHERE city_id = (SELECT city_id FROM market_listings WHERE id = (SELECT listing_id FROM market_listing_reports WHERE id = ?))
             AND EXISTS (SELECT 1 FROM market_listing_reports WHERE id = ? AND status = 'closed' AND resolution_action_id = ?)`,
        ).bind(input.reportId, input.reportId, input.now, input.reportId, input.reportId, input.actionId),
      );
    }

    statements.push(this.database.prepare(
      `INSERT INTO market_listing_report_actions (id, report_id, actor_user_id, action, reason, created_at)
       SELECT ?, id, ?, ?, ?, ? FROM market_listing_reports
       WHERE id = ? AND status = 'closed' AND resolution_action_id = ?`,
    ).bind(input.actionId, input.actorUserId, input.action, input.reason, input.now, input.reportId, input.actionId));

    const results = await this.database.batch(statements);
    const reportChanged = Number(results[0]?.meta.changes ?? 0) === 1;
    const actionWritten = Number(results.at(-1)?.meta.changes ?? 0) === 1;
    if (input.action === 'hide_listing') {
      return reportChanged && Number(results[1]?.meta.changes ?? 0) === 1 && Number(results[2]?.meta.changes ?? 0) === 1 && actionWritten;
    }
    return reportChanged && actionWritten;
  }
}
