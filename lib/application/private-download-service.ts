import type {
  CreatePrivateDownloadTicketBody,
  PrivateDownloadResourceType,
  PrivateDownloadTicketView,
} from '../contracts/credentials.js';
import type { EntityIdProvider } from '../contracts/providers.js';
import { canEnterPortal, canManageOrganization, hasStaffCapability, type AuthenticatedPrincipal } from '../domain/access-control.js';
import type { PrivateFile } from '../domain/model.js';
import { OperationalError } from './errors.js';

export interface PrivateDownloadTarget {
  resourceType: PrivateDownloadResourceType;
  resourceId: string;
  file: PrivateFile;
  ownerUserId: string;
  organizationId?: string;
  credentialReviewStatus?: 'pending' | 'verified' | 'needs_correction' | 'rejected';
  marketListingStatus?: 'draft' | 'pending_review' | 'active_verified' | 'needs_correction' | 'paused' | 'expired' | 'closed' | 'removed';
}

export interface PrivateDownloadTicketRecord {
  id: string;
  fileId: string;
  viewerUserId: string;
  tokenHash: string;
  resourceType: PrivateDownloadResourceType;
  resourceId: string;
  createdAt: string;
  expiresAt: string;
  consumedAt?: string;
}

export interface PrivateDownloadRepository {
  resolveTarget(resourceType: PrivateDownloadResourceType, resourceId: string): Promise<PrivateDownloadTarget | null>;
  countActiveTickets(viewerUserId: string, now: string): Promise<number>;
  createTicket(input: { ticket: PrivateDownloadTicketRecord; accessEventId: string }): Promise<boolean>;
  findTicketByTokenHash(tokenHash: string): Promise<PrivateDownloadTicketRecord | null>;
  consumeTicket(input: { ticketId: string; consumedAt: string; accessEventId: string }): Promise<boolean>;
}

const DOWNLOAD_TTL_SECONDS = 5 * 60;
const MAX_ACTIVE_DOWNLOAD_TICKETS = 10;
const resourceTypes = new Set<PrivateDownloadResourceType>(['owned_resume', 'application_resume', 'credential_evidence', 'market_listing_file']);

function addSeconds(now: string, seconds: number): string {
  return new Date(Date.parse(now) + seconds * 1000).toISOString();
}

function authorizeTarget(principal: AuthenticatedPrincipal, target: PrivateDownloadTarget): void {
  if (principal.accountStatus !== 'active') {
    throw new OperationalError('forbidden', 'حساب فعال برای دریافت فایل لازم است.');
  }
  if (target.resourceType === 'owned_resume') {
    if (!canEnterPortal(principal, 'candidate') || target.ownerUserId !== principal.userId) {
      throw new OperationalError('forbidden', 'فقط صاحب رزومه می‌تواند این نسخه را دریافت کند.');
    }
    return;
  }
  if (target.resourceType === 'application_resume') {
    if (target.ownerUserId === principal.userId && canEnterPortal(principal, 'candidate')) return;
    if (
      !target.organizationId
      || !canManageOrganization({
        principal,
        organizationId: target.organizationId,
        action: 'review_applicants',
      })
    ) {
      throw new OperationalError('forbidden', 'فقط عضو فعال همان مرکز می‌تواند رزومه این درخواست را دریافت کند.');
    }
    return;
  }
  if (target.resourceType === 'market_listing_file') {
    if (target.ownerUserId === principal.userId && (canEnterPortal(principal, 'candidate') || canEnterPortal(principal, 'employer'))) return;
    if (!hasStaffCapability(principal, 'review_marketplace') || target.marketListingStatus !== 'pending_review') {
      throw new OperationalError('forbidden', 'فایل بازار فقط برای صاحب آگهی یا ناظر مجاز همان صف قابل دریافت است.');
    }
    return;
  }
  if (target.ownerUserId === principal.userId && canEnterPortal(principal, 'candidate')) return;
  if (!hasStaffCapability(principal, 'review_credentials') || target.credentialReviewStatus !== 'pending') {
    throw new OperationalError('forbidden', 'فایل مدرک فقط برای صاحب آن یا ناظر مجاز همان صف قابل دریافت است.');
  }
}

function validateTargetFile(target: PrivateDownloadTarget): void {
  if (target.file.deletedAt) throw new OperationalError('not_found', 'فایل پیدا نشد.');
  if (target.file.scanStatus !== 'clean') throw new OperationalError('file_rejected', 'فایل هنوز قابل دریافت نیست.');
  if (target.resourceType === 'credential_evidence' && target.file.purpose !== 'professional_credential') {
    throw new OperationalError('forbidden', 'کاربرد فایل با مدرک حرفه‌ای سازگار نیست.');
  }
  if ((target.resourceType === 'owned_resume' || target.resourceType === 'application_resume') && target.file.purpose !== 'resume') {
    throw new OperationalError('forbidden', 'کاربرد فایل با رزومه سازگار نیست.');
  }
  if (target.resourceType === 'market_listing_file' && !['market_listing_image', 'market_listing_document'].includes(target.file.purpose)) {
    throw new OperationalError('forbidden', 'کاربرد فایل با آگهی بازار سازگار نیست.');
  }
}

export class PrivateDownloadService {
  constructor(private readonly dependencies: {
    repository: PrivateDownloadRepository;
    ids: EntityIdProvider;
    tokens: { create(): string; hash(value: string): Promise<string> };
  }) {}

  async createTicket(
    principal: AuthenticatedPrincipal,
    body: CreatePrivateDownloadTicketBody,
    now: string,
  ): Promise<PrivateDownloadTicketView> {
    if (!resourceTypes.has(body.resourceType)) throw new OperationalError('validation_error', 'زمینه دریافت فایل معتبر نیست.');
    const resourceId = typeof body.resourceId === 'string' ? body.resourceId.trim() : '';
    if (!resourceId || resourceId.length > 160) throw new OperationalError('validation_error', 'شناسه زمینه فایل معتبر نیست.');
    const actionNow = new Date(now).toISOString();
    const target = await this.dependencies.repository.resolveTarget(body.resourceType, resourceId);
    if (!target) throw new OperationalError('not_found', 'فایل مرتبط با این زمینه پیدا نشد.');
    authorizeTarget(principal, target);
    validateTargetFile(target);
    if (await this.dependencies.repository.countActiveTickets(principal.userId, actionNow) >= MAX_ACTIVE_DOWNLOAD_TICKETS) {
      throw new OperationalError('rate_limited', 'تعداد بلیت‌های دریافت فعال بیش از حد مجاز است.', DOWNLOAD_TTL_SECONDS);
    }
    const token = this.dependencies.tokens.create();
    const ticket: PrivateDownloadTicketRecord = {
      id: this.dependencies.ids.create('download_ticket'),
      fileId: target.file.id,
      viewerUserId: principal.userId,
      tokenHash: await this.dependencies.tokens.hash(`private-download:${token}`),
      resourceType: target.resourceType,
      resourceId: target.resourceId,
      createdAt: actionNow,
      expiresAt: addSeconds(actionNow, DOWNLOAD_TTL_SECONDS),
    };
    if (!await this.dependencies.repository.createTicket({
      ticket,
      accessEventId: this.dependencies.ids.create('file_access_event'),
    })) {
      throw new OperationalError('conflict', 'بلیت دریافت فایل ساخته نشد؛ دوباره تلاش کنید.');
    }
    return {
      fileId: target.file.id,
      downloadUrl: `/api/v1/private-files/${encodeURIComponent(target.file.id)}/download?ticket=${encodeURIComponent(token)}`,
      expiresAt: ticket.expiresAt,
      filename: target.file.originalFilename,
      contentType: target.file.contentType,
    };
  }

  async prepareDownload(
    principal: AuthenticatedPrincipal,
    fileId: string,
    rawToken: string,
    now: string,
  ): Promise<{ ticket: PrivateDownloadTicketRecord; file: PrivateFile }> {
    if (!fileId || !rawToken || rawToken.length > 300) throw new OperationalError('unauthorized', 'بلیت دریافت معتبر نیست.');
    const ticket = await this.dependencies.repository.findTicketByTokenHash(
      await this.dependencies.tokens.hash(`private-download:${rawToken}`),
    );
    if (
      !ticket
      || ticket.fileId !== fileId
      || ticket.viewerUserId !== principal.userId
      || ticket.consumedAt
      || ticket.expiresAt <= new Date(now).toISOString()
    ) {
      throw new OperationalError('unauthorized', 'بلیت دریافت منقضی، استفاده‌شده یا متعلق به این حساب نیست.');
    }
    const target = await this.dependencies.repository.resolveTarget(ticket.resourceType, ticket.resourceId);
    if (!target || target.file.id !== ticket.fileId) throw new OperationalError('forbidden', 'زمینه بلیت دیگر معتبر نیست.');
    authorizeTarget(principal, target);
    validateTargetFile(target);
    return { ticket, file: target.file };
  }

  async consume(ticket: PrivateDownloadTicketRecord, now: string): Promise<void> {
    const consumed = await this.dependencies.repository.consumeTicket({
      ticketId: ticket.id,
      consumedAt: new Date(now).toISOString(),
      accessEventId: this.dependencies.ids.create('file_access_event'),
    });
    if (!consumed) throw new OperationalError('conflict', 'این بلیت هم‌زمان استفاده شده است؛ بلیت تازه بسازید.');
  }
}
