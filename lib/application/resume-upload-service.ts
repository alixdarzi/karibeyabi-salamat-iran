import type { CreateResumeVersionBody, CreateUploadTicketBody } from '../contracts/api-v1.js';
import type {
  CandidateProfileRepository,
  EntityIdProvider,
  PrivateFileRepository,
  ResumeUploadRepository,
} from '../contracts/providers.js';
import { canEnterPortal, type AuthenticatedPrincipal } from '../domain/access-control.js';
import type { PrivateFile, ResumeVersion } from '../domain/model.js';
import { FILE_POLICIES } from '../domain/policy.js';
import { OperationalError } from './errors.js';

type ResumeRepository = CandidateProfileRepository & PrivateFileRepository & ResumeUploadRepository;
type SupportedPrivateUploadPurpose = 'resume' | 'application_answer' | 'professional_credential' | 'market_listing_image' | 'market_listing_document';

export interface ResumeUploadDependencies {
  repository: ResumeRepository;
  ids: EntityIdProvider;
  tokens: {
    create(): string;
    hash(value: string): Promise<string>;
  };
}

export interface ResumeUploadTicketResult {
  fileId: string;
  uploadUrl: string;
  expiresAt: string;
}

const MAX_ACTIVE_UPLOAD_TICKETS = 3;
const UPLOAD_TTL_SECONDS = 10 * 60;

function assertUploadActor(principal: AuthenticatedPrincipal, purpose: SupportedPrivateUploadPurpose): void {
  const marketPurpose = purpose === 'market_listing_image' || purpose === 'market_listing_document';
  if (principal.accountStatus !== 'active' || (marketPurpose
    ? !canEnterPortal(principal, 'candidate') && !canEnterPortal(principal, 'employer')
    : !canEnterPortal(principal, 'candidate'))) {
    throw new OperationalError('forbidden', marketPurpose
      ? 'حساب فعال کارجو یا کارفرما برای فایل بازار لازم است.'
      : 'فقط کارجوی فعال می‌تواند این فایل خصوصی را بارگذاری کند.');
  }
}

function validateUploadMetadata(input: CreateUploadTicketBody): SupportedPrivateUploadPurpose {
  if (!(['resume', 'application_answer', 'professional_credential', 'market_listing_image', 'market_listing_document'] as string[]).includes(input.purpose)) {
    throw new OperationalError('forbidden', 'کاربرد فایل خصوصی در این مسیر مجاز نیست.');
  }
  const policy = FILE_POLICIES[input.purpose];
  if (!input.filename?.trim() || /[/\\\0]/.test(input.filename) || input.filename.length > 180) {
    throw new OperationalError('validation_error', 'نام فایل معتبر نیست.');
  }
  if (!policy.contentTypes.includes(input.contentType)) {
    throw new OperationalError('file_rejected', input.purpose === 'resume' ? 'رزومه باید فایل PDF باشد.' : 'فایل باید PDF، JPEG یا PNG باشد.');
  }
  if (!Number.isInteger(input.sizeBytes) || input.sizeBytes <= 0 || input.sizeBytes > policy.maxBytes) {
    throw new OperationalError('file_rejected', 'حجم رزومه خارج از محدوده مجاز است.');
  }
  if (!/^[a-f0-9]{64}$/i.test(input.sha256)) throw new OperationalError('validation_error', 'اثر انگشت فایل معتبر نیست.');
  return input.purpose as SupportedPrivateUploadPurpose;
}

function addSeconds(now: string, seconds: number): string {
  return new Date(Date.parse(now) + seconds * 1000).toISOString();
}

function containsAscii(bytes: Uint8Array, value: string, start = 0): boolean {
  const needle = new TextEncoder().encode(value);
  outer: for (let index = start; index <= bytes.length - needle.length; index += 1) {
    for (let offset = 0; offset < needle.length; offset += 1) {
      if (bytes[index + offset] !== needle[offset]) continue outer;
    }
    return true;
  }
  return false;
}

export function inspectResumePdf(bytes: Uint8Array): { safe: true; scannerReference: string } | { safe: false; reason: string } {
  if (bytes.length < 16 || !containsAscii(bytes.subarray(0, Math.min(bytes.length, 1024)), '%PDF-')) {
    return { safe: false, reason: 'ساختار فایل PDF معتبر نیست.' };
  }
  const trailerStart = Math.max(0, bytes.length - 2048);
  if (!containsAscii(bytes, '%%EOF', trailerStart)) return { safe: false, reason: 'پایان فایل PDF معتبر نیست.' };
  const blockedTokens = ['/JavaScript', '/JS', '/Launch', '/EmbeddedFile', '/OpenAction', '/AA'];
  if (blockedTokens.some((token) => containsAscii(bytes, token))) {
    return { safe: false, reason: 'رزومه شامل قابلیت فعال یا پیوست تعبیه‌شده مجاز نیست.' };
  }
  return { safe: true, scannerReference: 'pdf-structural-v1' };
}

function hasPrefix(bytes: Uint8Array, prefix: readonly number[]): boolean {
  return prefix.every((value, index) => bytes[index] === value);
}

function hasSuffix(bytes: Uint8Array, suffix: readonly number[]): boolean {
  const start = bytes.length - suffix.length;
  return start >= 0 && suffix.every((value, index) => bytes[start + index] === value);
}

export function inspectPrivateUpload(bytes: Uint8Array, contentType: string): { safe: true; scannerReference: string } | { safe: false; reason: string } {
  if (contentType === 'application/pdf') return inspectResumePdf(bytes);
  if (contentType === 'image/jpeg') {
    return bytes.length >= 4 && hasPrefix(bytes, [0xff, 0xd8, 0xff]) && hasSuffix(bytes, [0xff, 0xd9])
      ? { safe: true, scannerReference: 'jpeg-structural-v1' }
      : { safe: false, reason: 'ساختار فایل JPEG معتبر نیست.' };
  }
  if (contentType === 'image/png') {
    return bytes.length >= 20
      && hasPrefix(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
      && hasSuffix(bytes, [0x49, 0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82])
      ? { safe: true, scannerReference: 'png-structural-v1' }
      : { safe: false, reason: 'ساختار فایل PNG معتبر نیست.' };
  }
  if (contentType === 'image/webp') {
    return bytes.length >= 16
      && new TextDecoder('ascii').decode(bytes.subarray(0, 4)) === 'RIFF'
      && new TextDecoder('ascii').decode(bytes.subarray(8, 12)) === 'WEBP'
      ? { safe: true, scannerReference: 'webp-structural-v1' }
      : { safe: false, reason: 'ساختار فایل WebP معتبر نیست.' };
  }
  return { safe: false, reason: 'نوع فایل خصوصی پشتیبانی نمی‌شود.' };
}

export class ResumeUploadService {
  constructor(private readonly dependencies: ResumeUploadDependencies) {}

  async createTicket(principal: AuthenticatedPrincipal, body: CreateUploadTicketBody, now: string): Promise<ResumeUploadTicketResult> {
    const purpose = validateUploadMetadata(body);
    assertUploadActor(principal, purpose);
    if (await this.dependencies.repository.countActiveUploadTickets(principal.userId, now) >= MAX_ACTIVE_UPLOAD_TICKETS) {
      throw new OperationalError('rate_limited', 'تعداد بارگذاری‌های هم‌زمان بیش از حد مجاز است.', 600);
    }
    const fileId = this.dependencies.ids.create('private_file');
    const ticketId = this.dependencies.ids.create('upload_ticket');
    const token = this.dependencies.tokens.create();
    const expiresAt = addSeconds(now, UPLOAD_TTL_SECONDS);
    const file: PrivateFile = {
      id: fileId,
      ownerUserId: principal.userId,
      purpose,
      objectKey: `${purpose}/${principal.userId}/${fileId}`,
      originalFilename: body.filename.trim(),
      contentType: body.contentType,
      sizeBytes: body.sizeBytes,
      sha256: body.sha256.toLowerCase(),
      scanStatus: 'pending',
      createdAt: now,
    };
    await this.dependencies.repository.createUploadTicket({
      file,
      ticket: {
        id: ticketId,
        fileId,
        ownerUserId: principal.userId,
        tokenHash: await this.dependencies.tokens.hash(`resume-upload:${token}`),
        createdAt: now,
        expiresAt,
      },
    });
    return {
      fileId,
      uploadUrl: `/api/v1/private-files/${encodeURIComponent(fileId)}/content?ticket=${encodeURIComponent(token)}`,
      expiresAt,
    };
  }

  async claimTicket(principal: AuthenticatedPrincipal, fileId: string, token: string, now: string): Promise<PrivateFile> {
    if (!fileId || !token || token.length > 300) throw new OperationalError('unauthorized', 'بلیت بارگذاری معتبر نیست.');
    const ticket = await this.dependencies.repository.findUploadTicketByTokenHash(
      await this.dependencies.tokens.hash(`resume-upload:${token}`),
    );
    if (!ticket || ticket.fileId !== fileId || ticket.ownerUserId !== principal.userId || ticket.consumedAt) {
      throw new OperationalError('unauthorized', 'بلیت بارگذاری معتبر نیست.');
    }
    const file = await this.dependencies.repository.findById(fileId);
    if (!file || file.ownerUserId !== principal.userId || !['resume', 'application_answer', 'professional_credential', 'market_listing_image', 'market_listing_document'].includes(file.purpose) || file.deletedAt || file.scanStatus !== 'pending') {
      throw new OperationalError('forbidden', 'فایل بارگذاری متعلق به این حساب یا این مرحله نیست.');
    }
    assertUploadActor(principal, file.purpose as SupportedPrivateUploadPurpose);
    if (!await this.dependencies.repository.claimUploadTicket(ticket.id, now)) {
      throw new OperationalError('conflict', 'بلیت بارگذاری منقضی یا قبلاً استفاده شده است.');
    }
    return file;
  }

  async createResumeVersion(principal: AuthenticatedPrincipal, body: CreateResumeVersionBody, now: string): Promise<ResumeVersion> {
    assertUploadActor(principal, 'resume');
    const fileId = typeof body?.fileId === 'string' ? body.fileId.trim() : '';
    if (!fileId) throw new OperationalError('validation_error', 'فایل رزومه باید انتخاب شود.');
    const profile = await this.dependencies.repository.findCandidateProfileByUserId(principal.userId);
    if (!profile) throw new OperationalError('validation_error', 'پروفایل کارجو باید پیش از رزومه تکمیل شود.');
    const file = await this.dependencies.repository.findById(fileId);
    if (!file || file.ownerUserId !== principal.userId || file.purpose !== 'resume' || file.deletedAt) {
      throw new OperationalError('forbidden', 'فایل رزومه متعلق به این حساب نیست.');
    }
    if (file.scanStatus !== 'clean') throw new OperationalError('file_rejected', 'فایل رزومه هنوز امن و قابل استفاده تأیید نشده است.');
    const current = await this.dependencies.repository.findCurrentResumeVersion(profile.id);
    if (current?.fileId === file.id) return current;
    const version: ResumeVersion = {
      id: this.dependencies.ids.create('resume_version'),
      candidateProfileId: profile.id,
      fileId: file.id,
      originalFilename: file.originalFilename,
      createdAt: now,
      isCurrent: true,
    };
    await this.dependencies.repository.createCurrentResumeVersion(version);
    return version;
  }
}
