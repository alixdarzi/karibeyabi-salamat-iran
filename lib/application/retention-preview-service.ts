import type { AuthenticatedPrincipal } from '../domain/access-control.js';
import { hasStaffCapability } from '../domain/access-control.js';
import { PRIVATE_DATA_RETENTION_POLICY } from '../domain/retention-policy.js';
import type { RetentionPreviewView } from '../contracts/retention-preview.js';
import { OperationalError } from './errors.js';

export interface RetentionInventory {
  unclaimedPrivateFiles: number;
  blockedOrFailedPrivateFiles: number;
  expiredUploadTickets: number;
  consumedUploadTicketsPastAuditWindow: number;
  deletionPendingAccounts: number;
  accountsPastRecoveryWindow: number;
  protectedReferencedFiles: number;
  openReportHolds: number;
}

export interface RetentionPreviewRepository {
  readInventory(input: {
    generatedAt: string;
    unclaimedUploadCutoffAt: string;
    blockedFileCutoffAt: string;
    consumedTicketAuditCutoffAt: string;
    accountRecoveryCutoffAt: string;
  }): Promise<RetentionInventory>;
}

function subtractDays(value: string, days: number): string {
  const timestamp = Date.parse(value);
  if (!Number.isFinite(timestamp)) throw new OperationalError('validation_error', 'زمان گزارش نگهداری معتبر نیست.');
  return new Date(timestamp - days * 86_400_000).toISOString();
}

export class RetentionPreviewService {
  constructor(private readonly repository: RetentionPreviewRepository) {}

  async read(principal: AuthenticatedPrincipal, generatedAt: string, policyApproved: boolean): Promise<RetentionPreviewView> {
    if (!hasStaffCapability(principal, 'manage_staff')) {
      throw new OperationalError('forbidden', 'فقط مدیر سیستم می‌تواند پیش‌نمایش نگهداری داده را ببیند.');
    }
    const unclaimedUploadCutoffAt = subtractDays(generatedAt, PRIVATE_DATA_RETENTION_POLICY.unclaimedUploadTicketDays);
    const blockedFileCutoffAt = subtractDays(generatedAt, PRIVATE_DATA_RETENTION_POLICY.blockedOrFailedFileDays);
    const consumedTicketAuditCutoffAt = subtractDays(generatedAt, PRIVATE_DATA_RETENTION_POLICY.consumedTicketAuditDays);
    const accountRecoveryCutoffAt = subtractDays(generatedAt, PRIVATE_DATA_RETENTION_POLICY.accountRecoveryDays);
    const inventory = await this.repository.readInventory({
      generatedAt,
      unclaimedUploadCutoffAt,
      blockedFileCutoffAt,
      consumedTicketAuditCutoffAt,
      accountRecoveryCutoffAt,
    });

    return {
      generatedAt: new Date(generatedAt).toISOString(),
      policyVersion: PRIVATE_DATA_RETENTION_POLICY.version,
      policyStatus: policyApproved ? 'approved' : 'draft',
      mode: 'dry_run_only',
      deletionEnabled: false,
      containsPersonalData: false,
      legalHoldRegistryReady: false,
      summary: {
        fileReviewCandidates: inventory.unclaimedPrivateFiles + inventory.blockedOrFailedPrivateFiles,
        protectedReferencedFiles: inventory.protectedReferencedFiles,
        expiredTicketRecords: inventory.expiredUploadTickets + inventory.consumedUploadTicketsPastAuditWindow,
        accountsPastRecoveryWindow: inventory.accountsPastRecoveryWindow,
        openReportHolds: inventory.openReportHolds,
      },
      groups: [
        {
          id: 'unclaimed_private_files', label: 'بارگذاری‌های بدون استفاده', count: inventory.unclaimedPrivateFiles,
          cutoffAt: unclaimedUploadCutoffAt, disposition: 'review',
          detail: 'فایل‌هایی که بلیت بارگذاری‌شان مصرف نشده و هیچ ارجاع محصولی ندارند.',
        },
        {
          id: 'blocked_or_failed_private_files', label: 'فایل‌های مسدود یا ناموفق', count: inventory.blockedOrFailedPrivateFiles,
          cutoffAt: blockedFileCutoffAt, disposition: 'review',
          detail: 'فایل قدیمی با نتیجه اسکن مسدود یا ناموفق، فقط در صورت نداشتن هیچ ارجاع.',
        },
        {
          id: 'expired_upload_tickets', label: 'بلیت‌های مصرف‌نشده منقضی', count: inventory.expiredUploadTickets,
          cutoffAt: unclaimedUploadCutoffAt, disposition: 'review',
          detail: 'رکوردهای دسترسی منقضی که دیگر امکان بارگذاری ایجاد نمی‌کنند.',
        },
        {
          id: 'consumed_upload_ticket_audit', label: 'بلیت‌های مصرف‌شده خارج از بازه حسابرسی', count: inventory.consumedUploadTicketsPastAuditWindow,
          cutoffAt: consumedTicketAuditCutoffAt, disposition: 'review',
          detail: 'رکوردهای مصرف‌شده قدیمی‌تر از بازه پیشنهادی حسابرسی؛ فایل وابسته جداگانه ارزیابی می‌شود.',
        },
        {
          id: 'account_recovery_complete', label: 'حساب‌های عبورکرده از مهلت بازیابی', count: inventory.accountsPastRecoveryWindow,
          cutoffAt: accountRecoveryCutoffAt, disposition: 'review',
          detail: `از ${inventory.deletionPendingAccounts.toLocaleString('fa-IR')} حساب در انتظار حذف؛ فقط برای بازبینی ناشناس‌سازی.`,
        },
        {
          id: 'referenced_private_files', label: 'فایل‌های متصل و حفاظت‌شده', count: inventory.protectedReferencedFiles,
          disposition: 'preserve',
          detail: 'رزومه، پاسخ درخواست، مدرک، عکس پروفایل یا فایل بازار که هنوز به رکورد محصول متصل است.',
        },
      ],
      safeguards: [
        'این خروجی فقط جمع آماری است و نام فایل، کلید ذخیره‌سازی، شماره موبایل یا شناسه کاربر را برنمی‌گرداند.',
        'فایل متصل به رزومه، درخواست، مدرک، پروفایل یا آگهی بازار صرفاً بر اساس سن حذف نمی‌شود.',
        'تا تکمیل رجیستری نگهداری حقوقی و کنترل گزارش‌های باز، اجرای حذف غیرفعال باقی می‌ماند.',
        'تأیید سیاست نیز به‌تنهایی حذف را فعال نمی‌کند؛ اجرای بعدی باید جداگانه، ثبت‌شده و تکرارپذیر باشد.',
      ],
    };
  }
}
