import type {
  GrantAdminEntitlementBody,
  ModerateAdminJobBody,
  ModerateAdminOrganizationBody,
  RevokeAdminEntitlementBody,
} from '../contracts/admin-operations.js';
import type { AdminOperationsRepository, EntityIdProvider } from '../contracts/providers.js';
import { canEnterPortal, hasStaffCapability, type AuthenticatedPrincipal } from '../domain/access-control.js';
import { OperationalError } from './errors.js';

function requireStaff(principal: AuthenticatedPrincipal): void {
  if (!canEnterPortal(principal, 'staff')) {
    throw new OperationalError('forbidden', 'دسترسی پنل مدیریت برای این حساب فعال نیست.');
  }
}

function requireCapability(
  principal: AuthenticatedPrincipal,
  capability: 'review_jobs' | 'review_organizations' | 'grant_entitlements',
): void {
  requireStaff(principal);
  if (!hasStaffCapability(principal, capability)) {
    throw new OperationalError('forbidden', 'این اقدام در سطح دسترسی شما مجاز نیست.');
  }
}

function normalizedReason(value: unknown): string {
  if (typeof value !== 'string') throw new OperationalError('validation_error', 'دلیل اقدام الزامی است.');
  const reason = value.replace(/\s+/g, ' ').trim();
  if (reason.length < 8 || reason.length > 500) {
    throw new OperationalError('validation_error', 'دلیل اقدام باید بین ۸ تا ۵۰۰ نویسه باشد.');
  }
  return reason;
}

function requiredId(value: string, label: string): string {
  const id = value.trim();
  if (!id || id.length > 160) throw new OperationalError('validation_error', `${label} معتبر نیست.`);
  return id;
}

function requiredIso(value: unknown, label: string): string {
  if (typeof value !== 'string' || !Number.isFinite(Date.parse(value))) {
    throw new OperationalError('validation_error', `${label} معتبر نیست.`);
  }
  return new Date(value).toISOString();
}

export class AdminOperationsService {
  constructor(private readonly dependencies: {
    repository: AdminOperationsRepository;
    ids: EntityIdProvider;
  }) {}

  async read(principal: AuthenticatedPrincipal) {
    requireStaff(principal);
    const canReviewJobs = hasStaffCapability(principal, 'review_jobs');
    const canReviewOrganizations = hasStaffCapability(principal, 'review_organizations');
    const canGrantEntitlements = hasStaffCapability(principal, 'grant_entitlements');
    const canResolveAbuseReports = hasStaffCapability(principal, 'resolve_abuse_reports');
    const canReviewCredentials = hasStaffCapability(principal, 'review_credentials');
    const canReviewMarketplace = hasStaffCapability(principal, 'review_marketplace');
    if (!canReviewJobs && !canReviewOrganizations && !canGrantEntitlements && !canResolveAbuseReports && !canReviewCredentials && !canReviewMarketplace) {
      throw new OperationalError('forbidden', 'صف عملیاتی برای سطح دسترسی شما آماده نشده است.');
    }
    const workspace = await this.dependencies.repository.readWorkspace();
    return {
      jobs: canReviewJobs ? workspace.jobs : [],
      organizations: canReviewOrganizations ? workspace.organizations : [],
      entitlementOrganizations: canGrantEntitlements ? workspace.entitlementOrganizations : [],
      entitlements: canGrantEntitlements ? workspace.entitlements : [],
      audit: canReviewJobs || canReviewOrganizations || canGrantEntitlements ? workspace.audit : [],
      capabilities: { canReviewJobs, canReviewOrganizations, canGrantEntitlements, canResolveAbuseReports, canReviewCredentials, canReviewMarketplace },
    };
  }

  async moderateJob(
    principal: AuthenticatedPrincipal,
    jobId: string,
    body: ModerateAdminJobBody,
    now: string,
  ) {
    requireCapability(principal, 'review_jobs');
    const actions = new Set(['approve', 'request_changes', 'hide', 'reject']);
    if (!actions.has(body.action)) throw new OperationalError('validation_error', 'اقدام آگهی معتبر نیست.');
    const changed = await this.dependencies.repository.moderateJob({
      jobId: requiredId(jobId, 'شناسه آگهی'),
      actorUserId: principal.userId,
      action: body.action,
      reason: normalizedReason(body.reason),
      expectedUpdatedAt: requiredIso(body.expectedUpdatedAt, 'نسخه آگهی'),
      now: requiredIso(now, 'زمان اقدام'),
      auditId: this.dependencies.ids.create('audit_log'),
    });
    if (!changed) throw new OperationalError('conflict', 'آگهی تغییر کرده یا دیگر در این صف نیست؛ فهرست را تازه کنید.');
    return this.read(principal);
  }

  async moderateOrganization(
    principal: AuthenticatedPrincipal,
    organizationId: string,
    body: ModerateAdminOrganizationBody,
    now: string,
  ) {
    requireCapability(principal, 'review_organizations');
    const actions = new Set(['approve', 'request_changes', 'suspend', 'reject', 'restore']);
    if (!actions.has(body.action)) throw new OperationalError('validation_error', 'اقدام مرکز معتبر نیست.');
    const changed = await this.dependencies.repository.moderateOrganization({
      organizationId: requiredId(organizationId, 'شناسه مرکز'),
      actorUserId: principal.userId,
      action: body.action,
      reason: normalizedReason(body.reason),
      expectedUpdatedAt: requiredIso(body.expectedUpdatedAt, 'نسخه مرکز'),
      now: requiredIso(now, 'زمان اقدام'),
      auditId: this.dependencies.ids.create('audit_log'),
    });
    if (!changed) throw new OperationalError('conflict', 'مرکز تغییر کرده یا دیگر در این صف نیست؛ فهرست را تازه کنید.');
    return this.read(principal);
  }

  async grantEntitlement(
    principal: AuthenticatedPrincipal,
    organizationId: string,
    body: GrantAdminEntitlementBody,
    now: string,
  ) {
    requireCapability(principal, 'grant_entitlements');
    const types = new Set(['active_job_slot', 'job_extension', 'featured_job']);
    if (!types.has(body.type)) throw new OperationalError('validation_error', 'نوع سهمیه معتبر نیست.');
    if (!Number.isInteger(body.quantity) || body.quantity < 1 || body.quantity > 100) {
      throw new OperationalError('validation_error', 'تعداد سهمیه باید عددی بین ۱ تا ۱۰۰ باشد.');
    }
    const actionNow = requiredIso(now, 'زمان اقدام');
    const startsAt = body.startsAt ? requiredIso(body.startsAt, 'زمان شروع') : actionNow;
    const endsAt = body.endsAt ? requiredIso(body.endsAt, 'زمان پایان') : undefined;
    if (endsAt && Date.parse(endsAt) <= Date.parse(startsAt)) {
      throw new OperationalError('validation_error', 'زمان پایان باید پس از شروع باشد.');
    }
    const entitlement = await this.dependencies.repository.grantEntitlement({
      entitlementId: this.dependencies.ids.create('entitlement'),
      organizationId: requiredId(organizationId, 'شناسه مرکز'),
      actorUserId: principal.userId,
      type: body.type,
      quantity: body.quantity,
      startsAt,
      ...(endsAt ? { endsAt } : {}),
      reason: normalizedReason(body.reason),
      now: actionNow,
      auditId: this.dependencies.ids.create('audit_log'),
    });
    if (!entitlement) throw new OperationalError('not_found', 'مرکز برای اعطای سهمیه پیدا نشد.');
    return this.read(principal);
  }

  async revokeEntitlement(
    principal: AuthenticatedPrincipal,
    organizationId: string,
    entitlementId: string,
    body: RevokeAdminEntitlementBody,
    now: string,
  ) {
    requireCapability(principal, 'grant_entitlements');
    const changed = await this.dependencies.repository.revokeEntitlement({
      entitlementId: requiredId(entitlementId, 'شناسه سهمیه'),
      organizationId: requiredId(organizationId, 'شناسه مرکز'),
      actorUserId: principal.userId,
      reason: normalizedReason(body.reason),
      now: requiredIso(now, 'زمان اقدام'),
      auditId: this.dependencies.ids.create('audit_log'),
    });
    if (!changed) throw new OperationalError('conflict', 'سهمیه پیدا نشد یا قبلاً لغو شده است.');
    return this.read(principal);
  }
}
