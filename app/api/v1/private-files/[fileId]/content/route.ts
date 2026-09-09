import { env } from 'cloudflare:workers';
import { inspectPrivateUploadSecurity } from '../../../../../../lib/application/file-security-service';
import { OperationalError } from '../../../../../../lib/application/errors';
import { FILE_POLICIES } from '../../../../../../lib/domain/policy';
import { D1ApplicationStore } from '../../../../../../lib/infrastructure/d1-application-store';
import { createMalwareScannerRuntime, type MalwareScannerEnvironment } from '../../../../../../lib/infrastructure/http-malware-scanner';
import { operationalFailure, operationalSuccess, requireOperationalIdentity } from '../../../../../../lib/infrastructure/operational-api';
import { createResumeUploadService, sha256Hex } from '../../../../../../lib/infrastructure/resume-upload-api';

export const dynamic = 'force-dynamic';

function fileIdFrom(request: Request): string {
  const parts = new URL(request.url).pathname.split('/').filter(Boolean);
  return decodeURIComponent(parts.at(-2) ?? '');
}

async function readBodyWithinLimit(request: Request, maxBytes: number): Promise<ArrayBuffer> {
  if (!request.body) throw new OperationalError('file_rejected', 'فایل خصوصی ارسال نشده است.');
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel('resume exceeds private upload limit');
      throw new OperationalError('file_rejected', 'حجم فایل خارج از محدوده مجاز است.');
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes.buffer;
}

export async function PUT(request: Request) {
  let storedObjectKey: string | null = null;
  try {
    const { database, principal } = await requireOperationalIdentity(request);
    const bucket = (env as unknown as { MARKET_FILES?: R2Bucket }).MARKET_FILES;
    if (!bucket) throw new OperationalError('provider_unavailable', 'فضای خصوصی فایل موقتاً در دسترس نیست.');
    const declaredLength = Number(request.headers.get('content-length') ?? '0');
    const maximumSupportedBytes = Math.max(
      FILE_POLICIES.resume.maxBytes,
      FILE_POLICIES.application_answer.maxBytes,
      FILE_POLICIES.professional_credential.maxBytes,
      FILE_POLICIES.market_listing_image.maxBytes,
      FILE_POLICIES.market_listing_document.maxBytes,
    );
    if (Number.isFinite(declaredLength) && declaredLength > maximumSupportedBytes) {
      throw new OperationalError('file_rejected', 'حجم فایل خارج از محدوده مجاز است.');
    }
    const contentType = request.headers.get('content-type')?.split(';', 1)[0]?.trim();
    const supportedContentTypes = [
      ...FILE_POLICIES.resume.contentTypes,
      ...FILE_POLICIES.application_answer.contentTypes,
      ...FILE_POLICIES.professional_credential.contentTypes,
      ...FILE_POLICIES.market_listing_image.contentTypes,
      ...FILE_POLICIES.market_listing_document.contentTypes,
    ];
    if (!contentType || !supportedContentTypes.includes(contentType)) throw new OperationalError('file_rejected', 'نوع فایل خصوصی مجاز نیست.');
    const url = new URL(request.url);
    const fileId = fileIdFrom(request);
    const file = await createResumeUploadService(database).claimTicket(
      principal,
      fileId,
      url.searchParams.get('ticket') ?? '',
      new Date().toISOString(),
    );
    const store = new D1ApplicationStore(database);
    if (!['resume', 'application_answer', 'professional_credential', 'market_listing_image', 'market_listing_document'].includes(file.purpose)) {
      throw new OperationalError('forbidden', 'کاربرد فایل خصوصی معتبر نیست.');
    }
    const policy = FILE_POLICIES[file.purpose];
    if (contentType !== file.contentType || !policy.contentTypes.includes(contentType)) {
      await store.updateScanStatus(file.id, 'blocked', 'content-type-mismatch');
      throw new OperationalError('file_rejected', 'نوع فایل با بلیت بارگذاری سازگار نیست.');
    }
    if (declaredLength > 0 && declaredLength !== file.sizeBytes) {
      await store.updateScanStatus(file.id, 'blocked', 'declared-size-mismatch');
      throw new OperationalError('file_rejected', 'اندازه اعلام‌شده فایل با بلیت بارگذاری سازگار نیست.');
    }
    let body: ArrayBuffer;
    try {
      body = await readBodyWithinLimit(request, policy.maxBytes);
    } catch (error) {
      await store.updateScanStatus(file.id, 'blocked', 'size-limit');
      throw error;
    }
    if (body.byteLength !== file.sizeBytes || body.byteLength > policy.maxBytes) {
      await store.updateScanStatus(file.id, 'blocked', 'size-mismatch');
      throw new OperationalError('file_rejected', 'اندازه فایل با بلیت بارگذاری سازگار نیست.');
    }
    if (await sha256Hex(body) !== file.sha256) {
      await store.updateScanStatus(file.id, 'blocked', 'sha256-mismatch');
      throw new OperationalError('file_rejected', 'اثر انگشت فایل با بلیت بارگذاری سازگار نیست.');
    }
    const scanRuntime = createMalwareScannerRuntime(env as unknown as MalwareScannerEnvironment);
    const inspection = await inspectPrivateUploadSecurity({
      fileId: file.id,
      purpose: file.purpose,
      contentType: file.contentType,
      sha256: file.sha256,
      bytes: new Uint8Array(body),
      requireMalwareScan: scanRuntime.required,
      scanner: scanRuntime.scanner,
    });
    if (inspection.status === 'blocked') {
      await store.updateScanStatus(file.id, 'blocked', inspection.scannerReference);
      throw new OperationalError('file_rejected', inspection.reason);
    }
    if (inspection.status === 'failed') {
      await store.updateScanStatus(file.id, 'failed', inspection.scannerReference);
      throw new OperationalError('provider_unavailable', inspection.reason);
    }
    storedObjectKey = file.objectKey;
    await bucket.put(file.objectKey, body, {
      httpMetadata: { contentType: file.contentType },
      customMetadata: {
        ownerUserId: file.ownerUserId,
        fileId: file.id,
        purpose: file.purpose,
        sha256: file.sha256,
        originalFilename: encodeURIComponent(file.originalFilename),
      },
    });
    await store.updateScanStatus(file.id, 'clean', inspection.scannerReference);
    return operationalSuccess({ fileId: file.id, scanStatus: 'clean' as const, scanAssurance: inspection.assurance });
  } catch (error) {
    if (storedObjectKey) {
      const bucket = (env as unknown as { MARKET_FILES?: R2Bucket }).MARKET_FILES;
      try { await bucket?.delete(storedObjectKey); } catch { /* best-effort orphan cleanup */ }
    }
    return operationalFailure(error);
  }
}
