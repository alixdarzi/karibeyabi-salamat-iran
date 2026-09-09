import type {
  CreateMarketMessageReportBody,
  MarketConversationSummary,
  MarketConversationView,
  MarketMessageReportDetail,
  MarketMessageReportQueueItem,
  MarketMessageReportReceipt,
  ResolveMarketMessageReportBody,
} from '../contracts/market-conversations.js';
import type { EntityIdProvider } from '../contracts/providers.js';
import { canEnterPortal, hasStaffCapability, type AuthenticatedPrincipal } from '../domain/access-control.js';
import { OperationalError } from './errors.js';

export interface MarketConversationTarget {
  id: string;
  listingId: string;
  listingTitle: string;
  listingKind: 'equipment' | 'space';
  listingStatus: string;
  ownerUserId: string;
  starterUserId: string;
  updatedAt: string;
}

export interface MarketMessageReportTarget extends MarketConversationTarget {
  messageId: string;
  senderUserId: string;
}

export interface MarketConversationRepository {
  listForUser(userId: string): Promise<MarketConversationSummary[]>;
  findConversation(conversationId: string): Promise<MarketConversationTarget | null>;
  findOrCreateConversation(input: { conversationId: string; listingId: string; starterUserId: string; now: string }): Promise<MarketConversationTarget | null>;
  readConversation(conversationId: string, viewerUserId: string): Promise<MarketConversationView | null>;
  markRead(input: { conversationId: string; viewerUserId: string; readAt: string }): Promise<void>;
  countRecentMessages(input: { conversationId: string; senderUserId: string; since: string }): Promise<number>;
  addMessage(input: { messageId: string; conversationId: string; senderUserId: string; senderRole: 'owner' | 'interested'; body: string; now: string }): Promise<boolean>;
  findMessageReportTarget(messageId: string): Promise<MarketMessageReportTarget | null>;
  createMessageReport(input: { id: string; target: MarketMessageReportTarget; reporterUserId: string; reasonCode: MarketMessageReportQueueItem['reasonCode']; details?: string; priority: MarketMessageReportQueueItem['priority']; now: string }): Promise<boolean>;
  listOpenMessageReports(): Promise<MarketMessageReportQueueItem[]>;
  readMessageReport(reportId: string): Promise<MarketMessageReportDetail | null>;
  appendReportAccess(input: { actionId: string; reportId: string; actorUserId: string; now: string }): Promise<boolean>;
  closeMessageReport(input: { actionId: string; reportId: string; actorUserId: string; reason: string; expectedUpdatedAt: string; now: string }): Promise<boolean>;
}

function requireParticipantAccount(principal: AuthenticatedPrincipal): void {
  if (principal.accountStatus !== 'active' || (!canEnterPortal(principal, 'candidate') && !canEnterPortal(principal, 'employer'))) {
    throw new OperationalError('forbidden', 'حساب فعال کارجو یا کارفرما برای گفت‌وگوی بازار لازم است.');
  }
}

function id(value: unknown, label: string): string {
  if (typeof value !== 'string') throw new OperationalError('validation_error', `${label} معتبر نیست.`);
  const normalized = value.trim();
  if (!normalized || normalized.length > 160) throw new OperationalError('validation_error', `${label} معتبر نیست.`);
  return normalized;
}

function iso(value: unknown, label: string): string {
  if (typeof value !== 'string' || !Number.isFinite(Date.parse(value))) throw new OperationalError('validation_error', `${label} معتبر نیست.`);
  return new Date(value).toISOString();
}

function messageBody(value: unknown): string {
  if (typeof value !== 'string') throw new OperationalError('validation_error', 'متن پیام معتبر نیست.');
  const normalized = value.trim();
  if (!normalized || normalized.length > 2000) throw new OperationalError('validation_error', 'پیام باید بین ۱ تا ۲۰۰۰ نویسه باشد.');
  return normalized;
}

function reportDetails(value: unknown): string | undefined {
  if (value === undefined || value === null || value === '') return undefined;
  if (typeof value !== 'string') throw new OperationalError('validation_error', 'توضیح گزارش معتبر نیست.');
  const normalized = value.replace(/\s+/g, ' ').trim();
  if (normalized.length > 1000) throw new OperationalError('validation_error', 'توضیح گزارش نباید بیشتر از ۱۰۰۰ نویسه باشد.');
  return normalized || undefined;
}

function resolutionReason(value: unknown): string {
  if (typeof value !== 'string') throw new OperationalError('validation_error', 'دلیل اقدام الزامی است.');
  const normalized = value.replace(/\s+/g, ' ').trim();
  if (normalized.length < 8 || normalized.length > 500) throw new OperationalError('validation_error', 'دلیل اقدام باید بین ۸ تا ۵۰۰ نویسه باشد.');
  return normalized;
}

function roleFor(principal: AuthenticatedPrincipal, target: MarketConversationTarget): 'owner' | 'interested' {
  if (target.ownerUserId === principal.userId) return 'owner';
  if (target.starterUserId === principal.userId) return 'interested';
  throw new OperationalError('forbidden', 'این گفت‌وگو متعلق به این حساب نیست.');
}

const publicStatuses = new Set(['pending_review', 'active_verified']);
const reportReasons = new Set<MarketMessageReportQueueItem['reasonCode']>(['misleading_information', 'privacy_violation', 'harassment', 'payment_request', 'impersonation', 'other']);

export class MarketConversationService {
  constructor(private readonly dependencies: { repository: MarketConversationRepository; ids: EntityIdProvider }) {}

  async list(principal: AuthenticatedPrincipal) {
    requireParticipantAccount(principal);
    return { conversations: await this.dependencies.repository.listForUser(principal.userId) };
  }

  async start(principal: AuthenticatedPrincipal, listingId: string, now: string): Promise<MarketConversationView> {
    requireParticipantAccount(principal);
    const target = await this.dependencies.repository.findOrCreateConversation({
      conversationId: this.dependencies.ids.create('market_conversation'),
      listingId: id(listingId, 'شناسه آگهی'),
      starterUserId: principal.userId,
      now: iso(now, 'زمان شروع'),
    });
    if (!target) throw new OperationalError('not_found', 'این آگهی واقعی برای شروع گفت‌وگو در دسترس نیست.');
    roleFor(principal, target);
    return this.read(principal, target.id, now);
  }

  async read(principal: AuthenticatedPrincipal, conversationId: string, now: string): Promise<MarketConversationView> {
    requireParticipantAccount(principal);
    const target = await this.requireConversation(conversationId);
    roleFor(principal, target);
    await this.dependencies.repository.markRead({ conversationId: target.id, viewerUserId: principal.userId, readAt: iso(now, 'زمان مشاهده') });
    const view = await this.dependencies.repository.readConversation(target.id, principal.userId);
    if (!view) throw new OperationalError('not_found', 'گفت‌وگو پیدا نشد.');
    return view;
  }

  async send(principal: AuthenticatedPrincipal, conversationId: string, body: unknown, now: string): Promise<MarketConversationView> {
    requireParticipantAccount(principal);
    const target = await this.requireConversation(conversationId);
    const senderRole = roleFor(principal, target);
    if (!publicStatuses.has(target.listingStatus)) throw new OperationalError('conflict', 'این آگهی اکنون فعال نیست و گفت‌وگو فقط خواندنی است.');
    const actionNow = iso(now, 'زمان پیام');
    if (await this.dependencies.repository.countRecentMessages({ conversationId: target.id, senderUserId: principal.userId, since: new Date(Date.parse(actionNow) - 10 * 60 * 1000).toISOString() }) >= 20) {
      throw new OperationalError('rate_limited', 'تعداد پیام‌های پی‌درپی زیاد است؛ کمی بعد دوباره تلاش کنید.', 600);
    }
    if (!await this.dependencies.repository.addMessage({
      messageId: this.dependencies.ids.create('market_message'),
      conversationId: target.id,
      senderUserId: principal.userId,
      senderRole,
      body: messageBody(body),
      now: actionNow,
    })) throw new OperationalError('conflict', 'آگهی یا گفت‌وگو تغییر کرده است؛ دوباره تلاش کنید.');
    return this.read(principal, target.id, actionNow);
  }

  async reportMessage(principal: AuthenticatedPrincipal, messageId: string, body: CreateMarketMessageReportBody, now: string): Promise<MarketMessageReportReceipt> {
    requireParticipantAccount(principal);
    if (!reportReasons.has(body.reasonCode)) throw new OperationalError('validation_error', 'دلیل گزارش معتبر نیست.');
    const target = await this.dependencies.repository.findMessageReportTarget(id(messageId, 'شناسه پیام'));
    if (!target) throw new OperationalError('not_found', 'پیام بازار پیدا نشد.');
    roleFor(principal, target);
    if (target.senderUserId === principal.userId) throw new OperationalError('validation_error', 'پیام خودتان قابل گزارش نیست.');
    const createdAt = iso(now, 'زمان گزارش');
    const reportId = this.dependencies.ids.create('market_message_report');
    const priority = body.reasonCode === 'payment_request' ? 'urgent' : ['privacy_violation', 'harassment', 'impersonation'].includes(body.reasonCode) ? 'high' : 'normal';
    if (!await this.dependencies.repository.createMessageReport({ id: reportId, target, reporterUserId: principal.userId, reasonCode: body.reasonCode, details: reportDetails(body.details), priority, now: createdAt })) {
      throw new OperationalError('conflict', 'یک گزارش باز برای همین پیام قبلاً ثبت شده است.');
    }
    return { id: reportId, status: 'open', createdAt };
  }

  async listReports(principal: AuthenticatedPrincipal) {
    if (!hasStaffCapability(principal, 'resolve_abuse_reports')) throw new OperationalError('forbidden', 'رسیدگی به گزارش تخلف برای این حساب مجاز نیست.');
    return { reports: await this.dependencies.repository.listOpenMessageReports() };
  }

  async readReport(principal: AuthenticatedPrincipal, reportId: string, now: string): Promise<MarketMessageReportDetail> {
    if (!hasStaffCapability(principal, 'resolve_abuse_reports')) throw new OperationalError('forbidden', 'رسیدگی به گزارش تخلف برای این حساب مجاز نیست.');
    const report = await this.dependencies.repository.readMessageReport(id(reportId, 'شناسه گزارش'));
    if (!report || report.status !== 'open') throw new OperationalError('not_found', 'گزارش باز پیدا نشد.');
    if (!await this.dependencies.repository.appendReportAccess({ actionId: this.dependencies.ids.create('market_message_report_action'), reportId: report.id, actorUserId: principal.userId, now: iso(now, 'زمان دسترسی') })) {
      throw new OperationalError('conflict', 'گزارش دیگر باز نیست؛ صف را تازه کنید.');
    }
    return report;
  }

  async closeReport(principal: AuthenticatedPrincipal, reportId: string, body: ResolveMarketMessageReportBody, now: string) {
    if (!hasStaffCapability(principal, 'resolve_abuse_reports')) throw new OperationalError('forbidden', 'رسیدگی به گزارش تخلف برای این حساب مجاز نیست.');
    if (body.action !== 'close') throw new OperationalError('validation_error', 'اقدام گزارش معتبر نیست.');
    if (!await this.dependencies.repository.closeMessageReport({
      actionId: this.dependencies.ids.create('market_message_report_action'),
      reportId: id(reportId, 'شناسه گزارش'),
      actorUserId: principal.userId,
      reason: resolutionReason(body.reason),
      expectedUpdatedAt: iso(body.expectedUpdatedAt, 'نسخه گزارش'),
      now: iso(now, 'زمان اقدام'),
    })) throw new OperationalError('conflict', 'گزارش تغییر کرده یا قبلاً بسته شده است.');
    return this.listReports(principal);
  }

  private async requireConversation(conversationId: string): Promise<MarketConversationTarget> {
    const target = await this.dependencies.repository.findConversation(id(conversationId, 'شناسه گفت‌وگو'));
    if (!target) throw new OperationalError('not_found', 'گفت‌وگو پیدا نشد.');
    return target;
  }
}
