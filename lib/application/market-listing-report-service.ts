import type {
  CreateMarketListingReportBody,
  MarketListingReportPriority,
  MarketListingReportQueueItem,
  MarketListingReportReasonCode,
  MarketListingReportReceipt,
  ResolveMarketListingReportBody,
} from '../contracts/market-listing-reports.js';
import type { EntityIdProvider } from '../contracts/providers.js';
import { canEnterPortal, hasStaffCapability, type AuthenticatedPrincipal } from '../domain/access-control.js';
import { OperationalError } from './errors.js';

export interface ReportableMarketListingTarget {
  listingId: string;
  listingKind: 'equipment' | 'space';
  ownerUserId: string;
  listingTitle: string;
}

export interface MarketListingReportRepository {
  findTarget(listingId: string): Promise<ReportableMarketListingTarget | null>;
  create(input: {
    id: string;
    listingId: string;
    reporterUserId: string;
    reasonCode: MarketListingReportReasonCode;
    details?: string;
    priority: MarketListingReportPriority;
    now: string;
  }): Promise<boolean>;
  listOpen(): Promise<MarketListingReportQueueItem[]>;
  resolve(input: {
    actionId: string;
    moderationEventId: string;
    reportId: string;
    actorUserId: string;
    action: ResolveMarketListingReportBody['action'];
    reason: string;
    expectedUpdatedAt: string;
    now: string;
  }): Promise<boolean>;
}

const allReasons = new Set<MarketListingReportReasonCode>([
  'misleading_information',
  'unsafe_equipment',
  'suspected_counterfeit',
  'ownership_or_authority',
  'space_use_or_license',
  'privacy_violation',
  'payment_request',
  'other',
]);

function requireParticipantAccount(principal: AuthenticatedPrincipal): void {
  if (principal.accountStatus !== 'active' || (!canEnterPortal(principal, 'candidate') && !canEnterPortal(principal, 'employer'))) {
    throw new OperationalError('forbidden', 'حساب فعال کارجو یا کارفرما برای ثبت گزارش آگهی لازم است.');
  }
}

function requireResolver(principal: AuthenticatedPrincipal): void {
  if (!hasStaffCapability(principal, 'resolve_abuse_reports')) {
    throw new OperationalError('forbidden', 'رسیدگی به گزارش آگهی بازار برای این حساب مجاز نیست.');
  }
}

function requiredId(value: unknown, label: string): string {
  if (typeof value !== 'string') throw new OperationalError('validation_error', `${label} معتبر نیست.`);
  const normalized = value.trim();
  if (!normalized || normalized.length > 160) throw new OperationalError('validation_error', `${label} معتبر نیست.`);
  return normalized;
}

function requiredIso(value: unknown, label: string): string {
  if (typeof value !== 'string' || !Number.isFinite(Date.parse(value))) throw new OperationalError('validation_error', `${label} معتبر نیست.`);
  return new Date(value).toISOString();
}

function optionalDetails(value: unknown): string | undefined {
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

function priorityFor(reasonCode: MarketListingReportReasonCode): MarketListingReportPriority {
  if (reasonCode === 'payment_request') return 'urgent';
  if (['unsafe_equipment', 'suspected_counterfeit', 'ownership_or_authority', 'space_use_or_license', 'privacy_violation'].includes(reasonCode)) return 'high';
  return 'normal';
}

function reasonMatchesKind(reasonCode: MarketListingReportReasonCode, kind: ReportableMarketListingTarget['listingKind']): boolean {
  if (reasonCode === 'unsafe_equipment' || reasonCode === 'suspected_counterfeit') return kind === 'equipment';
  if (reasonCode === 'space_use_or_license') return kind === 'space';
  return true;
}

export class MarketListingReportService {
  constructor(private readonly dependencies: { repository: MarketListingReportRepository; ids: EntityIdProvider }) {}

  async create(principal: AuthenticatedPrincipal, listingId: string, body: CreateMarketListingReportBody, now: string): Promise<MarketListingReportReceipt> {
    requireParticipantAccount(principal);
    if (!allReasons.has(body.reasonCode)) throw new OperationalError('validation_error', 'دلیل گزارش معتبر نیست.');
    const target = await this.dependencies.repository.findTarget(requiredId(listingId, 'شناسه آگهی'));
    if (!target) throw new OperationalError('not_found', 'آگهی فعالی برای گزارش پیدا نشد.');
    if (target.ownerUserId === principal.userId) throw new OperationalError('validation_error', 'آگهی خودتان قابل گزارش نیست.');
    if (!reasonMatchesKind(body.reasonCode, target.listingKind)) throw new OperationalError('validation_error', 'این دلیل با نوع آگهی سازگار نیست.');
    const createdAt = requiredIso(now, 'زمان گزارش');
    const id = this.dependencies.ids.create('market_listing_report');
    if (!await this.dependencies.repository.create({
      id,
      listingId: target.listingId,
      reporterUserId: principal.userId,
      reasonCode: body.reasonCode,
      details: optionalDetails(body.details),
      priority: priorityFor(body.reasonCode),
      now: createdAt,
    })) throw new OperationalError('conflict', 'یک گزارش باز برای همین آگهی قبلاً ثبت شده است.');
    return { id, status: 'open', createdAt };
  }

  async list(principal: AuthenticatedPrincipal) {
    requireResolver(principal);
    return { reports: await this.dependencies.repository.listOpen() };
  }

  async resolve(principal: AuthenticatedPrincipal, reportId: string, body: ResolveMarketListingReportBody, now: string) {
    requireResolver(principal);
    if (body.action !== 'close' && body.action !== 'hide_listing') throw new OperationalError('validation_error', 'اقدام گزارش معتبر نیست.');
    const changed = await this.dependencies.repository.resolve({
      actionId: this.dependencies.ids.create('market_listing_report_action'),
      moderationEventId: this.dependencies.ids.create('market_moderation_event'),
      reportId: requiredId(reportId, 'شناسه گزارش'),
      actorUserId: principal.userId,
      action: body.action,
      reason: resolutionReason(body.reason),
      expectedUpdatedAt: requiredIso(body.expectedUpdatedAt, 'نسخه گزارش'),
      now: requiredIso(now, 'زمان اقدام'),
    });
    if (!changed) throw new OperationalError('conflict', 'گزارش یا آگهی تغییر کرده است؛ صف را تازه کنید.');
    return this.list(principal);
  }
}
