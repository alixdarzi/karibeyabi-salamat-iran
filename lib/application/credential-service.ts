import type {
  AdminCredentialAction,
  AdminCredentialQueueItem,
  AdminCredentialWorkspace,
  CandidateCredentialView,
  CandidateCredentialWorkspace,
  CreateCandidateCredentialBody,
  ResubmitCandidateCredentialBody,
  ReviewAdminCredentialBody,
  ReviewableCredentialType,
} from '../contracts/credentials.js';
import type { EntityIdProvider } from '../contracts/providers.js';
import { canEnterPortal, hasStaffCapability, type AuthenticatedPrincipal } from '../domain/access-control.js';
import type { PrivateFile } from '../domain/model.js';
import { OperationalError } from './errors.js';

export interface CredentialRecord extends CandidateCredentialView {
  candidateProfileId: string;
  candidateUserId: string;
  candidateLabel: string;
  evidenceFileId: string;
}

export interface CredentialRepository {
  findCandidateProfile(userId: string): Promise<{ id: string; displayName?: string } | null>;
  findPrivateFile(fileId: string): Promise<PrivateFile | null>;
  listForCandidate(userId: string): Promise<CandidateCredentialView[]>;
  findCredential(credentialId: string): Promise<CredentialRecord | null>;
  createCredential(input: {
    id: string;
    candidateProfileId: string;
    type: ReviewableCredentialType;
    label: string;
    licenseNumber?: string;
    expiresOn?: string;
    evidenceFileId: string;
    now: string;
  }): Promise<boolean>;
  resubmitCredential(input: {
    credentialId: string;
    candidateUserId: string;
    expectedUpdatedAt: string;
    type: ReviewableCredentialType;
    label: string;
    licenseNumber?: string;
    expiresOn?: string;
    evidenceFileId: string;
    now: string;
  }): Promise<boolean>;
  listPending(): Promise<AdminCredentialQueueItem[]>;
  reviewCredential(input: {
    credentialId: string;
    actorUserId: string;
    action: AdminCredentialAction;
    reason: string;
    expectedUpdatedAt: string;
    now: string;
    actionId: string;
  }): Promise<boolean>;
}

const allowedTypes = new Set<ReviewableCredentialType>(['professional_license', 'degree', 'plan_completion', 'other']);

function requireCandidate(principal: AuthenticatedPrincipal): void {
  if (!canEnterPortal(principal, 'candidate')) {
    throw new OperationalError('forbidden', 'فقط کارجوی فعال می‌تواند مدارک حرفه‌ای خود را مدیریت کند.');
  }
}

function requireCredentialReviewer(principal: AuthenticatedPrincipal): void {
  if (!hasStaffCapability(principal, 'review_credentials')) {
    throw new OperationalError('forbidden', 'بررسی مدارک برای سطح دسترسی شما مجاز نیست.');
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

function requiredIso(value: unknown, label: string): string {
  if (typeof value !== 'string' || !Number.isFinite(Date.parse(value))) {
    throw new OperationalError('validation_error', `${label} معتبر نیست.`);
  }
  return new Date(value).toISOString();
}

function normalizedCredentialBody(body: CreateCandidateCredentialBody) {
  if (!allowedTypes.has(body.type)) throw new OperationalError('validation_error', 'نوع مدرک معتبر نیست.');
  const label = typeof body.label === 'string' ? body.label.replace(/\s+/g, ' ').trim() : '';
  if (label.length < 2 || label.length > 120) {
    throw new OperationalError('validation_error', 'عنوان مدرک باید بین ۲ تا ۱۲۰ نویسه باشد.');
  }
  const licenseNumber = typeof body.licenseNumber === 'string'
    ? body.licenseNumber.replace(/\s+/g, ' ').trim()
    : '';
  if (licenseNumber && (licenseNumber.length < 2 || licenseNumber.length > 80)) {
    throw new OperationalError('validation_error', 'شماره مجوز باید بین ۲ تا ۸۰ نویسه باشد.');
  }
  const expiresOn = typeof body.expiresOn === 'string' ? body.expiresOn.trim() : '';
  if (expiresOn && (!/^\d{4}-\d{2}-\d{2}$/.test(expiresOn) || Number.isNaN(Date.parse(`${expiresOn}T00:00:00Z`)))) {
    throw new OperationalError('validation_error', 'تاریخ اعتبار مدرک معتبر نیست.');
  }
  const evidenceFileId = typeof body.evidenceFileId === 'string' ? body.evidenceFileId.trim() : '';
  if (!evidenceFileId || evidenceFileId.length > 160) {
    throw new OperationalError('validation_error', 'فایل مدرک باید انتخاب شود.');
  }
  return {
    type: body.type,
    label,
    ...(licenseNumber ? { licenseNumber } : {}),
    ...(expiresOn ? { expiresOn } : {}),
    evidenceFileId,
  };
}

async function requireEvidenceFile(repository: CredentialRepository, fileId: string, ownerUserId: string): Promise<void> {
  const file = await repository.findPrivateFile(fileId);
  if (!file || file.ownerUserId !== ownerUserId || file.purpose !== 'professional_credential' || file.deletedAt) {
    throw new OperationalError('forbidden', 'فایل مدرک متعلق به این حساب یا این کاربرد نیست.');
  }
  if (file.scanStatus !== 'clean') {
    throw new OperationalError('file_rejected', 'فایل مدرک هنوز امن و قابل بررسی تأیید نشده است.');
  }
}

export class CredentialService {
  constructor(private readonly dependencies: { repository: CredentialRepository; ids: EntityIdProvider }) {}

  async listCandidate(principal: AuthenticatedPrincipal): Promise<CandidateCredentialWorkspace> {
    requireCandidate(principal);
    return { credentials: await this.dependencies.repository.listForCandidate(principal.userId) };
  }

  async createCandidate(
    principal: AuthenticatedPrincipal,
    body: CreateCandidateCredentialBody,
    now: string,
  ): Promise<CandidateCredentialWorkspace> {
    requireCandidate(principal);
    const normalized = normalizedCredentialBody(body);
    const profile = await this.dependencies.repository.findCandidateProfile(principal.userId);
    if (!profile) throw new OperationalError('validation_error', 'پروفایل کارجو باید پیش از ثبت مدرک تکمیل شود.');
    await requireEvidenceFile(this.dependencies.repository, normalized.evidenceFileId, principal.userId);
    const created = await this.dependencies.repository.createCredential({
      id: this.dependencies.ids.create('credential'),
      candidateProfileId: profile.id,
      ...normalized,
      now: requiredIso(now, 'زمان ثبت'),
    });
    if (!created) throw new OperationalError('conflict', 'این فایل قبلاً برای یک مدرک ثبت شده است.');
    return this.listCandidate(principal);
  }

  async resubmitCandidate(
    principal: AuthenticatedPrincipal,
    credentialId: string,
    body: ResubmitCandidateCredentialBody,
    now: string,
  ): Promise<CandidateCredentialWorkspace> {
    requireCandidate(principal);
    const normalized = normalizedCredentialBody(body);
    await requireEvidenceFile(this.dependencies.repository, normalized.evidenceFileId, principal.userId);
    const changed = await this.dependencies.repository.resubmitCredential({
      credentialId: credentialId.trim(),
      candidateUserId: principal.userId,
      expectedUpdatedAt: requiredIso(body.expectedUpdatedAt, 'نسخه مدرک'),
      ...normalized,
      now: requiredIso(now, 'زمان ثبت'),
    });
    if (!changed) throw new OperationalError('conflict', 'مدرک تغییر کرده یا در وضعیت قابل اصلاح نیست؛ فهرست را تازه کنید.');
    return this.listCandidate(principal);
  }

  async listAdmin(principal: AuthenticatedPrincipal): Promise<AdminCredentialWorkspace> {
    requireCredentialReviewer(principal);
    return { credentials: await this.dependencies.repository.listPending() };
  }

  async reviewAdmin(
    principal: AuthenticatedPrincipal,
    credentialId: string,
    body: ReviewAdminCredentialBody,
    now: string,
  ): Promise<AdminCredentialWorkspace> {
    requireCredentialReviewer(principal);
    if (!new Set<AdminCredentialAction>(['approve', 'request_changes', 'reject']).has(body.action)) {
      throw new OperationalError('validation_error', 'اقدام بررسی مدرک معتبر نیست.');
    }
    const changed = await this.dependencies.repository.reviewCredential({
      credentialId: credentialId.trim(),
      actorUserId: principal.userId,
      action: body.action,
      reason: normalizedReason(body.reason),
      expectedUpdatedAt: requiredIso(body.expectedUpdatedAt, 'نسخه مدرک'),
      now: requiredIso(now, 'زمان اقدام'),
      actionId: this.dependencies.ids.create('credential_review_action'),
    });
    if (!changed) throw new OperationalError('conflict', 'مدرک تغییر کرده یا دیگر در صف بررسی نیست؛ فهرست را تازه کنید.');
    return this.listAdmin(principal);
  }
}
