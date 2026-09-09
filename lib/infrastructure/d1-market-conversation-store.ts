import type { MarketConversationRepository, MarketConversationTarget, MarketMessageReportTarget } from '../application/market-conversation-service.js';
import type { MarketConversationSummary, MarketConversationView, MarketMessageReportDetail, MarketMessageReportQueueItem, MarketMessageView } from '../contracts/market-conversations.js';
import { ensureMarketOperationsPersistence } from './d1-market-operations-store.js';
import { MARKET_CONVERSATION_SCHEMA_STATEMENTS } from '../../db/schema.js';

type TargetRow = { id: string; listing_id: string; listing_title: string; listing_kind: 'equipment' | 'space'; listing_status: string; owner_user_id: string; starter_user_id: string; updated_at: string };
type SummaryRow = TargetRow & { last_message_preview: string | null; unread_count: number };
type MessageRow = { id: string; sender_role: 'owner' | 'interested'; body: string; created_at: string; read_at: string | null };
type ReportRow = { id: string; listing_id: string; listing_title: string; listing_kind: 'equipment' | 'space'; message_id: string; reporter_user_id: string; reason_code: MarketMessageReportQueueItem['reasonCode']; details: string | null; priority: MarketMessageReportQueueItem['priority']; status: 'open' | 'closed'; created_at: string; updated_at: string };
type ReportTargetRow = TargetRow & { message_id: string; sender_user_id: string };

const readyDatabases = new WeakSet<object>();

export async function ensureMarketConversationPersistence(database: D1Database): Promise<void> {
  const key = database as unknown as object;
  if (readyDatabases.has(key)) return;
  await ensureMarketOperationsPersistence(database);
  await database.batch(MARKET_CONVERSATION_SCHEMA_STATEMENTS.map((statement) => database.prepare(statement)));
  readyDatabases.add(key);
}

function target(row: TargetRow): MarketConversationTarget {
  return { id: row.id, listingId: row.listing_id, listingTitle: row.listing_title, listingKind: row.listing_kind, listingStatus: row.listing_status, ownerUserId: row.owner_user_id, starterUserId: row.starter_user_id, updatedAt: row.updated_at };
}

function summary(row: SummaryRow, viewerUserId: string): MarketConversationSummary {
  const participantRole = row.owner_user_id === viewerUserId ? 'owner' : 'interested';
  return {
    id: row.id,
    listingId: row.listing_id,
    listingTitle: row.listing_title,
    listingKind: row.listing_kind,
    participantRole,
    ...(row.last_message_preview ? { lastMessagePreview: row.last_message_preview } : {}),
    unreadCount: Number(row.unread_count),
    canSend: row.listing_status === 'pending_review' || row.listing_status === 'active_verified',
    updatedAt: row.updated_at,
  };
}

function message(row: MessageRow): MarketMessageView {
  return { id: row.id, senderRole: row.sender_role, body: row.body, createdAt: row.created_at, ...(row.read_at ? { readAt: row.read_at } : {}) };
}

function report(row: ReportRow): MarketMessageReportQueueItem {
  return { id: row.id, listingId: row.listing_id, listingTitle: row.listing_title, listingKind: row.listing_kind, messageId: row.message_id, reporterUserId: row.reporter_user_id, reasonCode: row.reason_code, ...(row.details ? { details: row.details } : {}), priority: row.priority, status: row.status, createdAt: row.created_at, updatedAt: row.updated_at };
}

const TARGET_SELECT = `SELECT c.id, c.listing_id, l.title AS listing_title, l.kind AS listing_kind,
  l.status AS listing_status, c.owner_user_id, c.starter_user_id, c.updated_at
  FROM market_conversations c JOIN market_listings l ON l.id = c.listing_id`;

const REPORT_SELECT = `SELECT r.id, r.listing_id, l.title AS listing_title, l.kind AS listing_kind,
  r.message_id, r.reporter_user_id, r.reason_code, r.details, r.priority, r.status, r.created_at, r.updated_at
  FROM market_message_reports r JOIN market_listings l ON l.id = r.listing_id`;

export class D1MarketConversationStore implements MarketConversationRepository {
  constructor(private readonly database: D1Database) {}

  async listForUser(userId: string): Promise<MarketConversationSummary[]> {
    const result = await this.database.prepare(
      `SELECT c.id, c.listing_id, l.title AS listing_title, l.kind AS listing_kind,
              l.status AS listing_status, c.owner_user_id, c.starter_user_id, c.updated_at,
              (SELECT SUBSTR(m.body, 1, 120) FROM market_messages m WHERE m.id = c.last_message_id) AS last_message_preview,
              (SELECT COUNT(*) FROM market_messages m WHERE m.conversation_id = c.id AND m.sender_user_id <> ? AND m.read_at IS NULL) AS unread_count
       FROM market_conversations c JOIN market_listings l ON l.id = c.listing_id
       WHERE c.owner_user_id = ? OR c.starter_user_id = ?
       ORDER BY c.updated_at DESC, c.id DESC LIMIT 100`,
    ).bind(userId, userId, userId).all<SummaryRow>();
    return (result.results ?? []).map((row) => summary(row, userId));
  }

  async findConversation(conversationId: string): Promise<MarketConversationTarget | null> {
    const row = await this.database.prepare(`${TARGET_SELECT} WHERE c.id = ?`).bind(conversationId).first<TargetRow>();
    return row ? target(row) : null;
  }

  async findOrCreateConversation(input: { conversationId: string; listingId: string; starterUserId: string; now: string }): Promise<MarketConversationTarget | null> {
    await this.database.prepare(
      `INSERT OR IGNORE INTO market_conversations
        (id, listing_id, starter_user_id, owner_user_id, created_at, updated_at)
       SELECT ?, l.id, ?, l.owner_user_id, ?, ?
       FROM market_listings l JOIN app_users owner ON owner.id = l.owner_user_id
       WHERE l.id = ? AND l.owner_user_id <> ? AND l.status IN ('pending_review', 'active_verified')
         AND owner.account_status = 'active'`,
    ).bind(input.conversationId, input.starterUserId, input.now, input.now, input.listingId, input.starterUserId).run();
    const row = await this.database.prepare(
      `${TARGET_SELECT} WHERE c.listing_id = ? AND c.starter_user_id = ?`,
    ).bind(input.listingId, input.starterUserId).first<TargetRow>();
    return row ? target(row) : null;
  }

  async readConversation(conversationId: string, viewerUserId: string): Promise<MarketConversationView | null> {
    const row = await this.database.prepare(
      `SELECT c.id, c.listing_id, l.title AS listing_title, l.kind AS listing_kind,
              l.status AS listing_status, c.owner_user_id, c.starter_user_id, c.updated_at,
              (SELECT SUBSTR(m.body, 1, 120) FROM market_messages m WHERE m.id = c.last_message_id) AS last_message_preview,
              (SELECT COUNT(*) FROM market_messages m WHERE m.conversation_id = c.id AND m.sender_user_id <> ? AND m.read_at IS NULL) AS unread_count
       FROM market_conversations c JOIN market_listings l ON l.id = c.listing_id
       WHERE c.id = ? AND (c.owner_user_id = ? OR c.starter_user_id = ?)`,
    ).bind(viewerUserId, conversationId, viewerUserId, viewerUserId).first<SummaryRow>();
    if (!row) return null;
    const messages = await this.database.prepare(
      `SELECT id, sender_role, body, created_at, read_at FROM market_messages
       WHERE conversation_id = ? ORDER BY created_at, id LIMIT 500`,
    ).bind(conversationId).all<MessageRow>();
    return { ...summary(row, viewerUserId), messages: (messages.results ?? []).map(message) };
  }

  async markRead(input: { conversationId: string; viewerUserId: string; readAt: string }): Promise<void> {
    await this.database.prepare(
      `UPDATE market_messages SET read_at = ?
       WHERE conversation_id = ? AND sender_user_id <> ? AND read_at IS NULL
         AND EXISTS (SELECT 1 FROM market_conversations c WHERE c.id = ? AND (c.owner_user_id = ? OR c.starter_user_id = ?))`,
    ).bind(input.readAt, input.conversationId, input.viewerUserId, input.conversationId, input.viewerUserId, input.viewerUserId).run();
  }

  async countRecentMessages(input: { conversationId: string; senderUserId: string; since: string }): Promise<number> {
    const row = await this.database.prepare(
      `SELECT COUNT(*) AS count FROM market_messages WHERE conversation_id = ? AND sender_user_id = ? AND created_at >= ?`,
    ).bind(input.conversationId, input.senderUserId, input.since).first<{ count: number }>();
    return Number(row?.count ?? 0);
  }

  async addMessage(input: { messageId: string; conversationId: string; senderUserId: string; senderRole: 'owner' | 'interested'; body: string; now: string }): Promise<boolean> {
    const results = await this.database.batch([
      this.database.prepare(
        `INSERT INTO market_messages (id, conversation_id, sender_user_id, sender_role, body, created_at)
         SELECT ?, c.id, ?, ?, ?, ? FROM market_conversations c
         JOIN market_listings l ON l.id = c.listing_id
         WHERE c.id = ? AND l.status IN ('pending_review', 'active_verified')
           AND ((? = 'owner' AND c.owner_user_id = ?) OR (? = 'interested' AND c.starter_user_id = ?))`,
      ).bind(input.messageId, input.senderUserId, input.senderRole, input.body, input.now, input.conversationId, input.senderRole, input.senderUserId, input.senderRole, input.senderUserId),
      this.database.prepare(
        `UPDATE market_conversations SET last_message_id = ?, updated_at = ?
         WHERE id = ? AND EXISTS (SELECT 1 FROM market_messages WHERE id = ? AND conversation_id = market_conversations.id)`,
      ).bind(input.messageId, input.now, input.conversationId, input.messageId),
    ]);
    return results.every((item) => Number(item.meta.changes ?? 0) === 1);
  }

  async findMessageReportTarget(messageId: string): Promise<MarketMessageReportTarget | null> {
    const row = await this.database.prepare(
      `SELECT c.id, c.listing_id, l.title AS listing_title, l.kind AS listing_kind,
              l.status AS listing_status, c.owner_user_id, c.starter_user_id, c.updated_at,
              m.id AS message_id, m.sender_user_id
       FROM market_messages m JOIN market_conversations c ON c.id = m.conversation_id
       JOIN market_listings l ON l.id = c.listing_id WHERE m.id = ?`,
    ).bind(messageId).first<ReportTargetRow>();
    return row ? { ...target(row), messageId: row.message_id, senderUserId: row.sender_user_id } : null;
  }

  async createMessageReport(input: { id: string; target: MarketMessageReportTarget; reporterUserId: string; reasonCode: MarketMessageReportQueueItem['reasonCode']; details?: string; priority: MarketMessageReportQueueItem['priority']; now: string }): Promise<boolean> {
    const result = await this.database.prepare(
      `INSERT OR IGNORE INTO market_message_reports
        (id, message_id, conversation_id, listing_id, reporter_user_id, reason_code, details, priority, status, created_at, updated_at)
       SELECT ?, m.id, c.id, c.listing_id, ?, ?, ?, ?, 'open', ?, ?
       FROM market_messages m JOIN market_conversations c ON c.id = m.conversation_id
       WHERE m.id = ? AND c.id = ? AND c.listing_id = ? AND m.sender_user_id <> ?
         AND (c.owner_user_id = ? OR c.starter_user_id = ?)`,
    ).bind(input.id, input.reporterUserId, input.reasonCode, input.details ?? null, input.priority, input.now, input.now, input.target.messageId, input.target.id, input.target.listingId, input.reporterUserId, input.reporterUserId, input.reporterUserId).run();
    return Number(result.meta.changes ?? 0) === 1;
  }

  async listOpenMessageReports(): Promise<MarketMessageReportQueueItem[]> {
    const result = await this.database.prepare(`${REPORT_SELECT} WHERE r.status = 'open' ORDER BY CASE r.priority WHEN 'urgent' THEN 0 WHEN 'high' THEN 1 ELSE 2 END, r.created_at, r.id LIMIT 100`).all<ReportRow>();
    return (result.results ?? []).map(report);
  }

  async readMessageReport(reportId: string): Promise<MarketMessageReportDetail | null> {
    const row = await this.database.prepare(`${REPORT_SELECT} WHERE r.id = ?`).bind(reportId).first<ReportRow>();
    if (!row) return null;
    const exact = await this.database.prepare(
      `SELECT m.id, m.sender_role, m.body, m.created_at, m.read_at FROM market_messages m
       JOIN market_message_reports r ON r.message_id = m.id WHERE r.id = ? AND r.status = 'open'`,
    ).bind(reportId).first<MessageRow>();
    if (!exact) return null;
    return { ...report(row), exactMessage: message(exact) };
  }

  async appendReportAccess(input: { actionId: string; reportId: string; actorUserId: string; now: string }): Promise<boolean> {
    const result = await this.database.prepare(
      `INSERT INTO market_message_report_actions (id, report_id, actor_user_id, action, reason, created_at)
       SELECT ?, id, ?, 'view_message', 'مشاهده پیام دقیقاً پیوندخورده به گزارش باز', ?
       FROM market_message_reports WHERE id = ? AND status = 'open'`,
    ).bind(input.actionId, input.actorUserId, input.now, input.reportId).run();
    return Number(result.meta.changes ?? 0) === 1;
  }

  async closeMessageReport(input: { actionId: string; reportId: string; actorUserId: string; reason: string; expectedUpdatedAt: string; now: string }): Promise<boolean> {
    const results = await this.database.batch([
      this.database.prepare(
        `UPDATE market_message_reports SET status = 'closed', updated_at = ?, resolution_action_id = ?
         WHERE id = ? AND status = 'open' AND updated_at = ?`,
      ).bind(input.now, input.actionId, input.reportId, input.expectedUpdatedAt),
      this.database.prepare(
        `INSERT INTO market_message_report_actions (id, report_id, actor_user_id, action, reason, created_at)
         SELECT ?, id, ?, 'close', ?, ? FROM market_message_reports
         WHERE id = ? AND status = 'closed' AND resolution_action_id = ?`,
      ).bind(input.actionId, input.actorUserId, input.reason, input.now, input.reportId, input.actionId),
    ]);
    return results.every((item) => Number(item.meta.changes ?? 0) === 1);
  }
}
