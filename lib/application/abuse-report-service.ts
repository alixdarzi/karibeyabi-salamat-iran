import type {
  AbuseReportDetail,
  AbuseReportPriority,
  AbuseReportQueueItem,
  AbuseReportReasonCode,
  AbuseReportReceipt,
  AbuseReportResolutionAction,
  CreateAbuseReportBody,
  ResolveAbuseReportBody,
} from '../contracts/abuse-reports.js';
import type { EntityIdProvider } from '../contracts/providers.js';
import {
  canManageOrganization,
  hasStaffCapability,
  type AuthenticatedPrincipal,
} from '../domain/access-control.js';
import { OperationalError } from './errors.js';

export interface ReportableJobTarget {
  jobId: string;
  organizationId: string;
  organizationName: string;
  targetTitle: string;
}

export interface ReportableMessageTarget extends ReportableJobTarget {
  messageId: string;
  applicationId: string;
  conversationId: string;
  candidateUserId: string;
  senderUserId: string;
}

export interface AbuseReportRepository {
  findJobTarget(jobId: string): Promise<ReportableJobTarget | null>;
  findMessageTarget(messageId: string): Promise<ReportableMessageTarget | null>;
  create(input: {
    id: string;
    reporterUserId: string;
    targetType: 'job' | 'message';
    targetId: string;
    jobId: string;
    organizationId: string;
    applicationId?: string;
    conversationId?: string;
    messageId?: string;
    reasonCode: AbuseReportReasonCode;
    details?: string;
    priority: AbuseReportPriority;
    now: string;
  }): Promise<boolean>;
  listOpen(): Promise<AbuseReportQueueItem[]>;
  readDetail(reportId: string): Promise<AbuseReportDetail | null>;
  appendMessageAccess(input: {
    actionId: string;
    reportId: string;
    actorUserId: string;
    reason: string;
    now: string;
  }): Promise<boolean>;
  resolve(input: {
    actionId: string;
    reportId: string;
    actorUserId: string;
    action: AbuseReportResolutionAction;
    reason: string;
    expectedUpdatedAt: string;
    now: string;
  }): Promise<boolean>;
}

const reasonCodes = new Set<AbuseReportReasonCode>([
  'misleading_information',
  'privacy_violation',
  'harassment',
  'payment_request',
  'unrelated_documents',
  'impersonation',
  'other',
]);

function requiredId(value: unknown, label: string): string {
  if (typeof value !== 'string') throw new OperationalError('validation_error', `${label} معتبر نیست.`);
  const normalized = value.trim();
  if (!normalized || normalized.length > 160) throw new OperationalError('validation_error', `${label} معتبر نیست.`);
  return normalized;
}

function optionalDetails(value: unknown): string | undefined {
  if (value === undefined || value === null || value === '') return undefined;
  if (typeof value !== 'string') throw new OperationalError('validation_error', 'توضیح گزارش معتبر نیست.');
  const details = value.replace(/\s+/g, ' ').trim();
  if (details.length > 1000) throw new OperationalError('validation_error', 'توضیح گزارش نباید بیشتر از ۱۰۰۰ نویسه باشد.');
  return details || undefined;
}

function normalizedReason(value: unknown): string {
  if (typeof value !== 'string') throw new OperationalError('validation_error', 'دلیل اقدام الزامی است.');
  const reason = value.replace(/\s+/g, ' ').trim();
  if (reason.length < 8 || reason.length > 500) {
    throw new OperationalError('validation_error', 'دلیل اقدام باید بین ۸ تا ۵۰۰ نویسه باشد.');
  }
  return reason;
}

function requiredIso(value: unknown, label: string): string {
  if (typeof value !== 'string' || !Number.isFinite(Date.parse(value))) {
    throw new OperationalError('validation_error', `${label} معتبر نیست.`);
  }
  return new Date(value).toISOString();
}

function priorityFor(reasonCode: AbuseReportReasonCode): AbuseReportPriority {
  if (reasonCode === 'payment_request') return 'urgent';
  if (['privacy_violation', 'harassment', 'impersonation'].includes(reasonCode)) return 'high';
  return 'normal';
}

function requireReporter(principal: AuthenticatedPrincipal): void {
  if (principal.accountStatus !== 'active') {
    throw new OperationalError('forbidden', 'ثبت گزارش برای این حساب در دسترس نیست.');
  }
}

function requireResolver(principal: AuthenticatedPrincipal): void {
  if (!hasStaffCapability(principal, 'resolve_abuse_reports')) {
    throw new OperationalError('forbidden', 'رسیدگی به گزارش تخلف برای این حساب مجاز نیست.');
  }
}

export class AbuseReportService {
  constructor(private readonly dependencies: { repository: AbuseReportRepository; ids: EntityIdProvider }) {}

  async create(
    principal: AuthenticatedPrincipal,
    body: CreateAbuseReportBody,
    now: string,
  ): Promise<AbuseReportReceipt> {
    requireReporter(principal);
    if (!reasonCodes.has(body.reasonCode)) throw new OperationalError('validation_error', 'دلیل گزارش معتبر نیست.');
    if (body.targetType !== 'job' && body.targetType !== 'message') {
      throw new OperationalError('validation_error', 'نوع هدف گزارش معتبر نیست.');
    }
    const targetId = requiredId(body.targetId, 'شناسه هدف');
    const details = optionalDetails(body.details);
    const actionNow = requiredIso(now, 'زمان گزارش');
    const target = body.targetType === 'job'
      ? await this.dependencies.repository.findJobTarget(targetId)
      : await this.dependencies.repository.findMessageTarget(targetId);
    if (!target) throw new OperationalError('not_found', 'موردی برای گزارش پیدا نشد.');

    if (body.targetType === 'message') {
      const message = target as ReportableMessageTarget;
      const isCandidate = message.candidateUserId === principal.userId;
      const isEmployer = canManageOrganization({
        principal,
        organizationId: message.organizationId,
        action: 'review_applicants',
      });
      if (!isCandidate && !isEmployer) {
        throw new OperationalError('forbidden', 'فقط طرف‌های همین گفت‌وگو می‌توانند پیام را گزارش کنند.');
      }
      if (message.senderUserId === principal.userId) {
        throw new OperationalError('validation_error', 'پیام خودتان قابل گزارش نیست.');
      }
    }

    const id = this.dependencies.ids.create('abuse_report');
    const created = await this.dependencies.repository.create({
      id,
      reporterUserId: principal.userId,
      targetType: body.targetType,
      targetId,
      jobId: target.jobId,
      organizationId: target.organizationId,
      ...(body.targetType === 'message' ? {
        applicationId: (target as ReportableMessageTarget).applicationId,
        conversationId: (target as ReportableMessageTarget).conversationId,
        messageId: (target as ReportableMessageTarget).messageId,
      } : {}),
      reasonCode: body.reasonCode,
      ...(details ? { details } : {}),
      priority: priorityFor(body.reasonCode),
      now: actionNow,
    });
    if (!created) throw new OperationalError('conflict', 'یک گزارش باز برای همین مورد قبلاً ثبت شده است.');
    return { id, status: 'open', createdAt: actionNow };
  }

  async list(principal: AuthenticatedPrincipal) {
    requireResolver(principal);
    return { reports: await this.dependencies.repository.listOpen() };
  }

  async readDetail(
    principal: AuthenticatedPrincipal,
    reportId: string,
    now: string,
  ): Promise<AbuseReportDetail> {
    requireResolver(principal);
    const detail = await this.dependencies.repository.readDetail(requiredId(reportId, 'شناسه گزارش'));
    if (!detail) throw new OperationalError('not_found', 'گزارش پیدا نشد.');
    if (detail.exactMessage && detail.status === 'open') {
      await this.dependencies.repository.appendMessageAccess({
        actionId: this.dependencies.ids.create('abuse_report_action'),
        reportId: detail.id,
        actorUserId: principal.userId,
        reason: 'مشاهده پیام دقیقاً پیوندخورده به گزارش باز',
        now: requiredIso(now, 'زمان دسترسی'),
      });
      const refreshed = await this.dependencies.repository.readDetail(detail.id);
      if (!refreshed) throw new OperationalError('not_found', 'گزارش پیدا نشد.');
      return refreshed;
    }
    return detail;
  }

  async resolve(
    principal: AuthenticatedPrincipal,
    reportId: string,
    body: ResolveAbuseReportBody,
    now: string,
  ) {
    requireResolver(principal);
    const actions = new Set<AbuseReportResolutionAction>(['close', 'hide_job', 'suspend_organization']);
    if (!actions.has(body.action)) throw new OperationalError('validation_error', 'اقدام گزارش معتبر نیست.');
    const changed = await this.dependencies.repository.resolve({
      actionId: this.dependencies.ids.create('abuse_report_action'),
      reportId: requiredId(reportId, 'شناسه گزارش'),
      actorUserId: principal.userId,
      action: body.action,
      reason: normalizedReason(body.reason),
      expectedUpdatedAt: requiredIso(body.expectedUpdatedAt, 'نسخه گزارش'),
      now: requiredIso(now, 'زمان اقدام'),
    });
    if (!changed) throw new OperationalError('conflict', 'گزارش تغییر کرده یا قبلاً بسته شده است؛ صف را تازه کنید.');
    return this.list(principal);
  }
}
