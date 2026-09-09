import type {
  MalwareScanner,
  PilotReadinessView,
  PrivateUploadSecurityResult,
} from '../contracts/file-security.js';
import type { PrivateFilePurpose } from '../domain/model.js';
import { PRIVATE_DATA_RETENTION_POLICY } from '../domain/retention-policy.js';
import { inspectPrivateUpload } from './resume-upload-service.js';

export async function inspectPrivateUploadSecurity(input: {
  fileId: string;
  purpose: PrivateFilePurpose;
  contentType: string;
  sha256: string;
  bytes: Uint8Array;
  requireMalwareScan: boolean;
  scanner?: MalwareScanner;
}): Promise<PrivateUploadSecurityResult> {
  const structural = inspectPrivateUpload(input.bytes, input.contentType);
  if (!structural.safe) {
    return { status: 'blocked', scannerReference: 'structural-blocked', reason: structural.reason };
  }
  if (!input.scanner) {
    if (input.requireMalwareScan) {
      return {
        status: 'failed',
        scannerReference: 'malware-provider-missing',
        reason: 'اسکن کامل فایل موقتاً در دسترس نیست.',
      };
    }
    return { status: 'clean', scannerReference: structural.scannerReference, assurance: 'structural' };
  }
  const malware = await input.scanner.scan({
    fileId: input.fileId,
    purpose: input.purpose,
    contentType: input.contentType,
    sha256: input.sha256,
    bytes: input.bytes,
  });
  const reference = `${structural.scannerReference}+${input.scanner.providerName}:${malware.reference}`;
  if (malware.verdict === 'clean') return { status: 'clean', scannerReference: reference, assurance: 'malware' };
  if (malware.verdict === 'blocked') {
    return { status: 'blocked', scannerReference: reference, reason: 'فایل توسط اسکن امنیتی مسدود شد.' };
  }
  return { status: 'failed', scannerReference: reference, reason: 'اسکن کامل فایل موقتاً در دسترس نیست.' };
}

export function buildPilotReadiness(input: {
  checkedAt: string;
  malwareScannerConfigured: boolean;
  malwareScanRequired: boolean;
  retentionPolicyApproved: boolean;
  securityReviewedAt?: string;
  mapProvider?: string;
  mapProviderReady?: boolean;
}): PilotReadinessView {
  const gates: PilotReadinessView['gates'] = [
    {
      id: 'malware_scanner',
      label: 'اسکن کامل فایل',
      status: input.malwareScannerConfigured && input.malwareScanRequired ? 'ready' : 'blocked',
      detail: input.malwareScannerConfigured && input.malwareScanRequired
        ? 'اسکنر واقعی تنظیم شده و مسیر بارگذاری در حالت fail-closed است.'
        : 'کنترل ساختاری فعال است، اما اسکنر واقعی و حالت اجباری هنوز تنظیم نشده‌اند.',
    },
    {
      id: 'retention_policy',
      label: 'سیاست نگهداری داده',
      status: input.retentionPolicyApproved ? 'ready' : 'blocked',
      detail: input.retentionPolicyApproved
        ? `سیاست ${PRIVATE_DATA_RETENTION_POLICY.version} برای اجرا تأیید شده است.`
        : `سیاست ${PRIVATE_DATA_RETENTION_POLICY.version} پیش‌نویس است و حذف زمان‌دار هنوز اجرا نمی‌شود.`,
    },
    {
      id: 'security_review',
      label: 'بازبینی امنیتی پایلوت',
      status: input.securityReviewedAt ? 'ready' : 'blocked',
      detail: input.securityReviewedAt
        ? `آخرین تأیید امنیتی: ${input.securityReviewedAt}`
        : 'آزمون خودکار فعال است، اما بازبینی نهایی پایلوت ثبت نشده است.',
    },
    {
      id: 'map_provider',
      label: 'نقشه پرترافیک',
      status: input.mapProviderReady === true ? 'ready' : 'blocked',
      detail: input.mapProviderReady === true && input.mapProvider
        ? `ارائه‌دهنده تنظیم‌شده: ${input.mapProvider}`
        : 'کاشی عمومی OpenStreetMap فقط برای پیش‌نمایش است و ارائه‌دهنده پایلوت باید انتخاب شود.',
    },
    {
      id: 'sms_provider',
      label: 'پیامک واقعی',
      status: 'deferred',
      detail: 'طبق تصمیم محصول، اتصال پیامک به دروازه نهایی راه‌اندازی موکول شده است.',
    },
  ];
  const blockingCount = gates.filter((gate) => gate.status === 'blocked').length;
  return {
    readyForPilot: blockingCount === 0,
    blockingCount,
    checkedAt: input.checkedAt,
    retentionPolicyVersion: PRIVATE_DATA_RETENTION_POLICY.version,
    gates,
  };
}
