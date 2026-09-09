'use client';

import { FormEvent, useEffect, useMemo, useState } from 'react';
import type { DemoAccount } from './auth-onboarding';
import type { ApiSuccess } from '../lib/contracts/api-v1';
import type {
  AdminEntitlementType,
  AdminEntitlementView,
  AdminOperationsWorkspace,
  AdminOrganizationOption,
} from '../lib/contracts/admin-operations';
import type {
  AbuseReportDetail,
  AbuseReportQueueItem,
  AbuseReportWorkspace,
} from '../lib/contracts/abuse-reports';
import type { AdminCredentialQueueItem, AdminCredentialWorkspace } from '../lib/contracts/credentials';
import type { AdminMarketFileView, AdminMarketQueueItem, AdminMarketWorkspace } from '../lib/contracts/market-operations';
import type { MarketListingReportQueueItem, MarketListingReportWorkspace } from '../lib/contracts/market-listing-reports';
import type { MarketMessageReportDetail, MarketMessageReportQueueItem } from '../lib/contracts/market-conversations';
import type { PilotReadinessView } from '../lib/contracts/file-security';
import type { RetentionPreviewView } from '../lib/contracts/retention-preview';
import useModalFocus from './use-modal-focus';
import { downloadPrivateResource } from './private-download';
import UiIcon, { type UiIconName } from './ui-icon';

export type AdminDashboardTab = 'overview' | 'jobs' | 'market_equipment' | 'market_spaces' | 'organizations' | 'credentials' | 'reports' | 'entitlements' | 'security' | 'recovery' | 'audit';
type QueueType = 'job' | 'equipment' | 'space' | 'organization' | 'credential' | 'report';
type CaseStatus = 'pending' | 'approved' | 'needs_changes' | 'rejected' | 'hidden' | 'suspended' | 'closed';
type QueueItem = { id: string; title: string; subtitle: string; time: string; priority: 'normal' | 'high' | 'urgent'; status: CaseStatus; statusLabel: string; facts: Array<[string, string]>; note: string; updatedAt?: string; files?: AdminMarketFileView[]; reportSource?: 'application' | 'market_message' | 'market_listing' };
type AuditEntry = { id: string; action: string; target: string; reason: string; time: string };

interface AdminDashboardProps {
  account: DemoAccount;
  activeTab: AdminDashboardTab;
  onTabChange: (tab: AdminDashboardTab) => void;
  onExit: () => void;
  onSwitchRole: (role: 'candidate' | 'employer') => void;
  onSignOut: () => void;
}

const initialJobs: QueueItem[] = [
  { id: 'job-401', title: 'پرستار بخش ICU', subtitle: 'بیمارستان سپیدار · تهران', time: '۱۸ دقیقه پیش', priority: 'normal', status: 'pending', statusLabel: 'در انتظار بررسی', facts: [['حقوق', '۲۸ تا ۳۴ میلیون'], ['همکاری', 'تمام‌وقت'], ['ظرفیت', '۳ نفر'], ['انقضا', '۳۰ روز']], note: 'عنوان، شهر، برنامه شیفت و حقوق ساختاریافته‌اند. شماره مرکز تا تأیید مخفی می‌ماند.' },
  { id: 'job-402', title: 'پزشک عمومی مسئول فنی', subtitle: 'درمانگاه شبانه‌روزی نور · رشت', time: '۱ ساعت پیش', priority: 'high', status: 'pending', statusLabel: 'در انتظار بررسی', facts: [['حقوق', 'توافقی'], ['همکاری', 'شیفت عصر'], ['مجوز', 'الزامی'], ['انقضا', '۳۰ روز']], note: 'شرط مسئول فنی ثبت شده ولی شماره نظام پزشکی مسئول مرکز هنوز وارد نشده است.' },
  { id: 'job-403', title: 'کارشناس آزمایشگاه', subtitle: 'آزمایشگاه آریا · تهران', time: 'دیروز', priority: 'normal', status: 'needs_changes', statusLabel: 'منتظر اصلاح', facts: [['حقوق', 'ذکر نشده'], ['همکاری', 'پاره‌وقت'], ['شیفت', 'صبح'], ['ظرفیت', '۱ نفر']], note: 'نوع حقوق باید عددی، بازه یا توافقی انتخاب شود.' },
];

const initialOrganizations: QueueItem[] = [
  { id: 'org-201', title: 'کلینیک تخصصی مهر', subtitle: 'مرکز خصوصی · مشهد', time: '۳۲ دقیقه پیش', priority: 'normal', status: 'pending', statusLabel: 'در انتظار تأیید', facts: [['نوع مرکز', 'کلینیک تخصصی'], ['شعب', '۱ شعبه'], ['مالک', 'تأیید موبایل'], ['آگهی فعال', '۱ مورد']], note: 'نام مرکز و مجوز بهره‌برداری هم‌خوان هستند. نشانی دقیق فقط برای عملیات داخلی نمایش داده می‌شود.' },
  { id: 'org-202', title: 'مرکز جراحی سپهر', subtitle: 'مرکز جراحی محدود · کرج', time: '۲ ساعت پیش', priority: 'high', status: 'pending', statusLabel: 'در انتظار تأیید', facts: [['نوع مرکز', 'جراحی محدود'], ['شعب', '۲ شعبه'], ['مالک', 'تأیید موبایل'], ['مجوز', 'نیازمند تطبیق']], note: 'نام دارنده مجوز با نام نمایشی مالک مرکز تفاوت دارد و نیازمند توضیح است.' },
];

const initialCredentials: QueueItem[] = [
  { id: 'cred-701', title: 'مدرک حرفه‌ای پرستاری', subtitle: 'کارجوی نمونه ۱۴۲ · شماره نظام ماسک‌شده', time: '۴۵ دقیقه پیش', priority: 'normal', status: 'pending', statusLabel: 'در انتظار بررسی', facts: [['نوع مدرک', 'کارت نظام پرستاری'], ['فرمت', 'JPEG'], ['اسکن امنیتی', 'سالم'], ['انقضا', 'ندارد']], note: 'تصویر مدرک در نمونه نمایش داده نمی‌شود. فقط مدیر یا ناظر مدارک به فایل واقعی دسترسی خواهد داشت.' },
  { id: 'cred-702', title: 'پروانه طبابت', subtitle: 'کارجوی نمونه ۲۸۹ · شماره نظام ماسک‌شده', time: '۳ ساعت پیش', priority: 'high', status: 'pending', statusLabel: 'در انتظار بررسی', facts: [['نوع مدرک', 'پروانه طبابت'], ['فرمت', 'PDF'], ['اسکن امنیتی', 'سالم'], ['اعتبار', 'نیازمند تطبیق']], note: 'تاریخ اعتبار خوانا نیست و باید نسخه واضح‌تری درخواست شود.' },
];

const initialEquipmentCases: QueueItem[] = [
  { id: 'equipment-301', title: 'دستگاه سونوگرافی پرتابل', subtitle: 'شرکت تجهیز درمان آریا · تهران', time: '۲۶ دقیقه پیش', priority: 'normal', status: 'pending', statusLabel: 'در انتظار بررسی', facts: [['دسته', 'تصویربرداری'], ['وضعیت', 'بازسازی‌شده'], ['قیمت', '۱.۸۵ میلیارد'], ['مدرک', 'سابقه سرویس']], note: 'هویت شرکت ثبت شده است. شماره سریال، سابقه سرویس و متن گارانتی باید پیش از اعطای نشان بررسی شوند.' },
  { id: 'equipment-302', title: 'یونیت دندان‌پزشکی کامل', subtitle: 'فروشنده حقیقی · قزوین', time: '۱ ساعت پیش', priority: 'high', status: 'pending', statusLabel: 'در انتظار بررسی', facts: [['دسته', 'دندان‌پزشکی'], ['وضعیت', 'کارکرده'], ['قیمت', 'توافقی'], ['مالکیت', 'نیازمند مدرک']], note: 'فروشنده ادعای سلامت کامل دارد اما تصویر پلاک و مدرک مالکیت هنوز ارائه نشده است.' },
];

const initialSpaceCases: QueueItem[] = [
  { id: 'space-501', title: 'اتاق مجهز در کلینیک پزشکی', subtitle: 'کلینیک پزشکان نیلوفر · تهران', time: '۳۸ دقیقه پیش', priority: 'normal', status: 'pending', statusLabel: 'در انتظار بررسی', facts: [['نوع فضا', 'اتاق مطب'], ['واگذاری', 'اشتراک فضا'], ['متراژ', '۱۸ متر'], ['موقعیت', 'تقریبی']], note: 'هویت مرکز تأیید شده است. کاربری درمانی و اختیار واگذاری اتاق باید با مدرک مرتبط تطبیق داده شوند.' },
  { id: 'space-502', title: 'مطب دندان‌پزشکی تجهیزشده', subtitle: 'مالک مستقیم · کرج', time: '۲ ساعت پیش', priority: 'high', status: 'pending', statusLabel: 'در انتظار بررسی', facts: [['نوع فضا', 'مطب'], ['واگذاری', 'اجاره تجهیزشده'], ['متراژ', '۹۵ متر'], ['کاربری', 'تأییدنشده']], note: 'موقعیت عمومی درست و تقریبی است، ولی کاربری حرفه‌ای و فهرست تجهیزات باید اصلاح یا مستند شوند.' },
];

const initialReports: QueueItem[] = [
  { id: 'report-901', title: 'درخواست اطلاعات خارج از آگهی', subtitle: 'گزارش روی گفت‌وگوی درخواست ICU', time: '۹ دقیقه پیش', priority: 'urgent', status: 'pending', statusLabel: 'باز و فوری', facts: [['دلیل', 'درخواست مدرک نامرتبط'], ['گزارش‌دهنده', 'کارجوی نمونه'], ['مرکز', 'بیمارستان سپیدار'], ['پیام مرتبط', '۱ پیام']], note: 'فقط پیام علامت‌خورده و زمینه ضروری برای همین گزارش قابل مشاهده است.' },
  { id: 'report-902', title: 'حقوق متفاوت با متن آگهی', subtitle: 'گزارش روی آگهی کارشناس آزمایشگاه', time: '۱ ساعت پیش', priority: 'high', status: 'pending', statusLabel: 'باز', facts: [['دلیل', 'اطلاعات گمراه‌کننده'], ['گزارش‌دهنده', 'کارجوی نمونه'], ['مرکز', 'آزمایشگاه آریا'], ['پیوست', 'ندارد']], note: 'آگهی و سابقه تغییر حقوق باید با توضیح مرکز مقایسه شوند.' },
  { id: 'report-903', title: 'ادعای سلامت فنی نادرست', subtitle: 'گزارش بازار تجهیزات · مانیتور علائم حیاتی', time: '۲ ساعت پیش', priority: 'high', status: 'pending', statusLabel: 'باز', facts: [['دلیل بازار', 'سلامت یا اصالت گمراه‌کننده'], ['گزارش‌دهنده', 'خریدار نمونه'], ['نوع بازار', 'تجهیزات'], ['پیوست', 'یک تصویر']], note: 'گزارش فقط به ادعای سلامت، تصاویر مرتبط و سابقه ویرایش همین آگهی دسترسی دارد.', reportSource: 'market_listing' },
  { id: 'report-904', title: 'کاربری درمانی تأییدنشده', subtitle: 'گزارش بازار فضا · مطب تجهیزشده', time: 'دیروز', priority: 'normal', status: 'pending', statusLabel: 'باز', facts: [['دلیل بازار', 'کاربری یا موقعیت گمراه‌کننده'], ['گزارش‌دهنده', 'متقاضی نمونه'], ['نوع بازار', 'فضای درمانی'], ['موقعیت', 'فقط محدوده عمومی']], note: 'کاربری ادعاشده، مدرک اختیار واگذاری و محدوده عمومی باید بررسی شوند؛ نشانی خصوصی در این صف نمایش داده نمی‌شود.', reportSource: 'market_listing' },
];

const initialAudit: AuditEntry[] = [
  { id: 'a1', action: 'درخواست اصلاح آگهی', target: 'پرستار اتاق عمل · مرکز نمونه', reason: 'نوع شیفت در شرح و فیلد ساختاریافته متفاوت بود.', time: 'امروز، ۰۹:۴۲' },
  { id: 'a2', action: 'تأیید مرکز', target: 'درمانگاه آفتاب · قزوین', reason: 'مجوز بهره‌برداری و مالکیت مرکز تطبیق داده شد.', time: 'دیروز، ۱۷:۱۰' },
  { id: 'a3', action: 'تعلیق موقت مرکز', target: 'کلینیک نمونه ۲۴', reason: 'سه گزارش معتبر درباره دریافت وجه از کارجو ثبت شد.', time: 'دیروز، ۱۳:۲۵' },
];

const automatedSecurityEvidence = [
  { id: 'identity', title: 'هویت و نقش سمت سرور', detail: 'نشست، نقش کارکنان و عضویت فعال مرکز از پایگاه داده ساخته می‌شوند.', evidence: 'آزمون نشست و کنترل دسترسی' },
  { id: 'tenant', title: 'جداسازی اطلاعات مراکز', detail: 'متقاضی، یادداشت و آگهی فقط برای عضو فعال همان مرکز قابل دسترسی‌اند.', evidence: 'آزمون مرز سازمان و هم‌زمانی' },
  { id: 'files', title: 'فایل خصوصی و ثبت دسترسی', detail: 'بارگذاری و دریافت با بلیت یک‌بارمصرف، مالکیت، اسکن و سابقه دسترسی کنترل می‌شوند.', evidence: 'آزمون فایل، رزومه و مدرک' },
  { id: 'reports', title: 'کمینه‌سازی گزارش تخلف', detail: 'صف گزارش متن پیام و اطلاعات خصوصی را ندارد؛ مشاهده پیام دقیق ثبت می‌شود.', evidence: 'آزمون گزارش و دسترسی پشتیبانی' },
  { id: 'headers', title: 'محافظت مرورگر و پاسخ', detail: 'هدرهای ضد جاسازی، sniff، ارجاع و انتقال اجباری امن روی پاسخ‌ها اعمال می‌شوند.', evidence: 'ممیزی خودکار هدرهای امنیتی' },
  { id: 'retention', title: 'نگهداری بدون حذف زودهنگام', detail: 'فایل متصل حفاظت می‌شود و گزارش retention هیچ مسیر حذف یا داده شخصی ندارد.', evidence: 'آزمون dry-run نگهداری داده' },
] as const;

const manualSecurityReviews = [
  { id: 'roles', title: 'مرور حساب‌های واقعی کارکنان', detail: 'فهرست مدیر، ناظر و پشتیبانی با مسئول هر دسترسی امضا شود.' },
  { id: 'restore', title: 'آزمون بازیابی نسخه پشتیبان', detail: 'یک بازیابی واقعی در محیط جدا و زمان بازگشت ثبت شود.' },
  { id: 'incident', title: 'مسئول و مسیر رخداد امنیتی', detail: 'مالک پاسخ‌گویی، کانال تماس و زمان واکنش پیش از پایلوت مشخص شوند.' },
  { id: 'privacy', title: 'تأیید حقوقی حریم خصوصی', detail: 'فیلترهای فردی، دسترسی مرکز تأییدنشده و متن رضایت مرور شوند.' },
  { id: 'providers', title: 'محل پردازش ارائه‌دهنده‌ها', detail: 'اسکنر، نقشه، پیامک و فایل از نظر محل پردازش و قرارداد داده تأیید شوند.' },
] as const;

const recoveryRunbook = [
  { id: 'declare', title: 'اعلام رخداد و توقف تغییر مخرب', detail: 'زمان شروع، دامنه آسیب و آخرین زمان سالم ثبت شود؛ حذف، migration و پاک‌سازی تا تعیین مسئول متوقف بماند.', evidence: 'شناسه رخداد + زمان آخرین وضعیت سالم' },
  { id: 'd1', title: 'انتخاب نقطه بازیابی D1', detail: 'bookmark فعلی و نقطه سالم پیشنهادی ثبت شوند. بازیابی روی دیتابیس فعال فقط با تأیید مسئول رخداد انجام می‌شود.', evidence: 'bookmark پیش و پس از بازیابی + گزارش دستور' },
  { id: 'r2', title: 'بازیابی فایل خصوصی R2', detail: 'فایل فقط از نسخه دوم مستقل و با همان کلید، نوع و checksum برگردد؛ دوام سرویس جای نسخه پشتیبان حذف‌شده را نمی‌گیرد.', evidence: 'فهرست فایل + checksum + نتیجه نمونه‌خوانی' },
  { id: 'verify', title: 'کنترل یکپارچگی و دسترسی', detail: 'مهاجرت‌ها، شمارش رکوردها، مالکیت فایل، بلیت دانلود و یک سناریوی کارجو و کارفرما بررسی شوند.', evidence: 'چک‌لیست قبولی + زمان بازگشت سرویس' },
  { id: 'close', title: 'بستن بازیابی و ثبت یادگیری', detail: 'پایان رخداد فقط پس از تأیید سلامت، ثبت اثر کاربران و تعیین اقدام پیشگیرانه اعلام شود.', evidence: 'گزارش نهایی + اقدام اصلاحی دارای مسئول' },
] as const;

const incidentResponseRunbook = [
  { id: 'triage', title: 'تشخیص و ارزیابی', detail: 'منبع هشدار، داده درگیر، کاربران متاثر و شدت اولیه بدون کپی‌کردن داده شخصی در تیکت ثبت شوند.' },
  { id: 'contain', title: 'مهار', detail: 'نشست یا credential درگیر لغو، مسیر آسیب‌پذیر محدود و شواهد لازم بدون تغییر نگهداری شوند.' },
  { id: 'recover', title: 'رفع و بازیابی', detail: 'اصلاح در محیط جدا آزموده، سپس با برنامه بازگشت و کنترل یکپارچگی به سرویس منتقل شود.' },
  { id: 'communicate', title: 'هماهنگی و اطلاع‌رسانی', detail: 'مسئول محصول، امنیت، حقوقی و پشتیبانی طبق شدت و تعهدهای قانونی در جریان قرار گیرند.' },
  { id: 'improve', title: 'مرور پس از رخداد', detail: 'علت ریشه‌ای، خط زمانی، شکاف کنترل و اقدام قابل سنجش بدون سرزنش فردی ثبت شود.' },
] as const;

const recoveryOpenRequirements = [
  'فعال‌سازی R2 در حساب Cloudflare هنوز انجام نشده است.',
  'نسخه دوم مستقل فایل‌های خصوصی R2 هنوز تنظیم نشده است.',
  'جداسازی دسترسی مسئول فنی و بازبین مستقل هنوز پیکربندی نشده است.',
  'آزمون واقعی بازیابی و زمان RTO/RPO هنوز ثبت نشده است.',
] as const;

const recoveryObjectives = [
  { id: 'rto', value: '۴ ساعت', label: 'RTO کل سرویس', detail: 'از اعلام رخداد تا تأیید سلامت مسیرهای حیاتی.' },
  { id: 'd1-rpo', value: '۱۵ دقیقه', label: 'RPO داده ساختاریافته', detail: 'بیشترین فاصله پذیرفته‌شده تا نقطه سالم D1.' },
  { id: 'r2-rpo', value: '۲۴ ساعت', label: 'RPO فایل خصوصی', detail: 'بیشترین فاصله تا آخرین نسخه دوم تأییدشده R2.' },
] as const;

const recoveryDrillStages = [
  { id: 'prepare', title: 'آماده‌سازی محیط جدا', owner: 'مالک: مالک محصول', detail: 'شناسه محیط، داده ساختگی، دسترسی‌های موقت و نقطه بازگشت پیش از شروع ثبت شوند.' },
  { id: 'database', title: 'تمرین بازیابی D1', owner: 'مجری: مسئول فنی سامانه', detail: 'روی دیتابیس تمرینی تغییر کنترل‌شده ایجاد، bookmark قبلی انتخاب و زمان restore اندازه‌گیری شود.' },
  { id: 'files', title: 'تمرین بازیابی R2', owner: 'مجری: مسئول فنی سامانه', detail: 'fixtureهای غیرواقعی از نسخه دوم برگردند و کلید، نوع، اندازه و checksum آن‌ها تطبیق داده شود.' },
  { id: 'verify', title: 'تأیید مستقل و گزارش', owner: 'تأییدکننده: بازبین مستقل امنیت و بازیابی', detail: 'مسیرهای حیاتی، مرز دسترسی و زمان‌های واقعی بررسی و نتیجه بدون داده شخصی بایگانی شود.' },
] as const;

const recoveryAcceptanceCriteria = [
  'زمان بازگشت مسیرهای حیاتی از ۴ ساعت بیشتر نباشد.',
  'نقطه سالم D1 حداکثر ۱۵ دقیقه با زمان هدف فاصله داشته باشد.',
  'نسخه دوم فایل‌ها حداکثر ۲۴ ساعت عمر و checksum یکسان داشته باشد.',
  'سناریوی کارجو، کارفرما، مدیر و دانلود خصوصی پس از بازیابی موفق باشد.',
  'گزارش تمرین شامل زمان‌ها، شمارش جمعی، خطاها و اقدام اصلاحی باشد.',
] as const;

const recoveryStopConditions = [
  'شناسه محیط یا bucket با محیط تمرین یکسان نیست.',
  'bookmark فعلی، نسخه دوم یا راه بازگشت ثبت نشده است.',
  'مسئول رخداد یا تأییدکننده مستقل حضور ندارد.',
  'fixture شامل داده شخصی یا فایل واقعی کاربر است.',
] as const;

const recoveryDrillRoles = [
  { id: 'commander', title: 'مسئول رخداد', assignee: 'مالک محصول', detail: 'اعلام شروع و پایان، تصمیم توقف و هماهنگی ذی‌نفعان.', status: 'assigned' },
  { id: 'operator', title: 'اپراتور بازیابی', assignee: 'مسئول فنی سامانه', detail: 'اجرای مراحل فقط روی محیط تمرین و ثبت زمان و خروجی.', status: 'assigned' },
  { id: 'verifier', title: 'تأییدکننده مستقل', assignee: 'بازبین مستقل امنیت و بازیابی', detail: 'کنترل نتیجه بدون اجرای عملیات و امضای معیارهای قبولی.', status: 'assigned' },
] as const;

const recoveryEnvironmentSetup = [
  { id: 'identity', title: 'شناسه روشن محیط تمرین', detail: 'نام دیتابیس جدا با واژه drill ثبت شده و به Worker فعال متصل نیست.', status: 'ready', statusLabel: 'آماده' },
  { id: 'access', title: 'دسترسی موقت و کمینه', detail: 'دسترسی مجری و بازبین باید پس از فعال‌شدن منابع فایل به‌صورت جدا صادر شود.', status: 'open', statusLabel: 'باز' },
  { id: 'database', title: 'دیتابیس D1 تمرینی', detail: 'هر ۱۷ migration جاری و گردش استخدام کاملاً ساختگی با قیود رابطه‌ای ثبت شده‌اند.', status: 'ready', statusLabel: 'آماده' },
  { id: 'files', title: 'bucket و نسخه دوم تمرینی', detail: 'fixtureها محلی آماده‌اند؛ فعال‌سازی R2 در حساب Cloudflare پیش‌نیاز ساخت دو bucket جداست.', status: 'blocked', statusLabel: 'نیازمند R2' },
  { id: 'rollback', title: 'نقطه بازگشت پیش از شروع', detail: 'bookmark پایه D1 پس از migration، seed و کنترل یکپارچگی ثبت شده است.', status: 'ready', statusLabel: 'ثبت‌شده' },
  { id: 'cleanup', title: 'پاک‌سازی کنترل‌شده', detail: 'پس از اجرای تمرین و امضای گزارش، دسترسی‌ها و منابع طبق سیاست مصوب جمع می‌شوند.', status: 'open', statusLabel: 'باز' },
] as const;

const recoveryFixtureManifest = [
  { id: 'd1-core', kind: 'D1', title: 'گردش استخدام ساختگی', contents: '۲ کاربر، ۱ مرکز، ۱ شعبه، ۱ آگهی، ۱ پروفایل، ۱ درخواست و ۲ رویداد وضعیت', integrity: 'ثبت‌شده · شمارش و foreign key بدون خطا' },
  { id: 'd1-access', kind: 'D1', title: 'مرزهای دسترسی ساختگی', contents: 'کارجو، مالک مرکز و عضویت فعال با شناسه‌های صریحاً تمرینی', integrity: 'ساختار آماده · آزمون مجوز در مرحله اجرا' },
  { id: 'r2-resume', kind: 'R2', title: 'رزومه PDF غیرواقعی', contents: 'فایل passive محلی زیر پیشوند drill/fixtures با متادیتای غیرشخصی', integrity: 'محلی آماده · بارگذاری در انتظار R2' },
  { id: 'r2-image', kind: 'R2', title: 'تصویر مدرک غیرواقعی', contents: 'یک JPEG ساختگی بدون چهره یا اطلاعات هویتی', integrity: 'محلی آماده · بارگذاری در انتظار R2' },
] as const;

const recoveryEvidencePacket = [
  'شناسه تمرین، محیط، مسئولان و زمان شروع و پایان',
  'bookmarkهای قبل و بعد و زمان واقعی بازیابی D1',
  'نسخه manifest فایل، checksumها و نتیجه نمونه‌خوانی R2',
  'نتیجه سناریوهای دسترسی و مسیرهای حیاتی بدون شناسه کاربر',
  'انحراف از RTO/RPO، علت، اقدام اصلاحی، مسئول و موعد',
] as const;

const navItems: Array<{ id: AdminDashboardTab; label: string; icon: UiIconName }> = [
  { id: 'overview', label: 'نمای کلی', icon: 'chart' }, { id: 'jobs', label: 'بررسی آگهی', icon: 'briefcase' }, { id: 'market_equipment', label: 'تجهیزات', icon: 'storefront' }, { id: 'market_spaces', label: 'فضاها', icon: 'buildings' }, { id: 'organizations', label: 'تأیید مراکز', icon: 'seal-check' }, { id: 'credentials', label: 'مدارک کارجو', icon: 'file-text' }, { id: 'reports', label: 'گزارش تخلف', icon: 'warning' }, { id: 'entitlements', label: 'سهمیه‌ها', icon: 'ticket' }, { id: 'security', label: 'بازبینی امنیت', icon: 'shield-check' }, { id: 'recovery', label: 'تمرین بازیابی', icon: 'clock' }, { id: 'audit', label: 'سابقه حسابرسی', icon: 'file-text' },
];
const primaryMobileNavItems = navItems.filter((item) => ['overview', 'jobs', 'reports', 'organizations'].includes(item.id));

const actions: Record<string, { label: string; status: CaseStatus; statusLabel: string }> = {
  approve: { label: 'تأیید', status: 'approved', statusLabel: 'تأییدشده' }, changes: { label: 'درخواست اصلاح', status: 'needs_changes', statusLabel: 'منتظر اصلاح' }, reject: { label: 'رد', status: 'rejected', statusLabel: 'ردشده' }, hide: { label: 'مخفی‌کردن', status: 'hidden', statusLabel: 'مخفی‌شده' }, suspend: { label: 'تعلیق', status: 'suspended', statusLabel: 'تعلیق‌شده' }, close: { label: 'بستن گزارش', status: 'closed', statusLabel: 'بسته‌شده' },
};

function AdminNav({ activeTab, onTabChange, items = navItems, label = 'بخش‌های پنل مدیریت' }: Pick<AdminDashboardProps, 'activeTab' | 'onTabChange'> & { items?: typeof navItems; label?: string }) {
  return <nav className="dashboard-nav admin-nav" aria-label={label}>{items.map((item) => <button key={item.id} className={activeTab === item.id ? 'active' : ''} type="button" onClick={() => onTabChange(item.id)} aria-current={activeTab === item.id ? 'page' : undefined}><span aria-hidden="true"><UiIcon name={item.icon} size={19} /></span>{item.label}</button>)}</nav>;
}

function priorityLabel(priority: QueueItem['priority']) {
  return priority === 'urgent' ? 'فوری' : priority === 'high' ? 'اولویت بالا' : 'عادی';
}

type OperationalAdminWorkspace = AdminOperationsWorkspace & {
  capabilities: {
    canReviewJobs: boolean;
    canReviewOrganizations: boolean;
    canGrantEntitlements: boolean;
    canResolveAbuseReports: boolean;
    canReviewCredentials: boolean;
    canReviewMarketplace: boolean;
  };
};

function persianDate(value?: string) {
  if (!value) return 'بدون زمان';
  return new Date(value).toLocaleString('fa-IR', { dateStyle: 'short', timeStyle: 'short' });
}

function mapOperationalWorkspace(workspace: OperationalAdminWorkspace) {
  return {
    jobs: workspace.jobs.map<QueueItem>((item) => ({
      id: item.id,
      title: item.title,
      subtitle: `${item.organizationName} · ${item.cityName}`,
      time: persianDate(item.publishedAt ?? item.updatedAt),
      priority: 'normal',
      status: 'pending',
      statusLabel: 'در انتظار بررسی',
      facts: [['حرفه', item.category], ['برنامه', item.scheduleText], ['حقوق', item.salaryText], ['انقضا', item.expiresAt ? persianDate(item.expiresAt) : '۳۰ روز پس از انتشار']],
      note: 'این پرونده از داده پایدار خوانده شده است. اقدام مدیر وضعیت عمومی و سابقه حسابرسی را هم‌زمان تغییر می‌دهد.',
      updatedAt: item.updatedAt,
    })),
    organizations: workspace.organizations.map<QueueItem>((item) => ({
      id: item.id,
      title: item.publicName,
      subtitle: `${item.organizationType} · ${item.branchCount.toLocaleString('fa-IR')} شعبه`,
      time: persianDate(item.updatedAt),
      priority: 'normal',
      status: 'pending',
      statusLabel: item.verificationStatus === 'needs_correction' ? 'منتظر اصلاح' : 'در انتظار تأیید',
      facts: [['نوع مرکز', item.organizationType], ['شعب', item.branchCount.toLocaleString('fa-IR')], ['آگهی منتظر', item.pendingJobCount.toLocaleString('fa-IR')], ['وضعیت', item.verificationStatus === 'needs_correction' ? 'نیازمند اصلاح' : 'در انتظار']],
      note: 'نشانی دقیق شعب در این صف نمایش داده نمی‌شود. اقدام مدیر با دلیل و شناسه عامل ثبت می‌شود.',
      updatedAt: item.updatedAt,
    })),
    audit: workspace.audit.map<AuditEntry>((entry) => ({
      id: entry.id,
      action: entry.action,
      target: entry.entityLabel,
      reason: entry.reason,
      time: persianDate(entry.occurredAt),
    })),
  };
}

const abuseReasonLabels: Record<AbuseReportQueueItem['reasonCode'], string> = {
  misleading_information: 'اطلاعات گمراه‌کننده',
  privacy_violation: 'نقض حریم خصوصی',
  harassment: 'رفتار نامناسب یا آزار',
  payment_request: 'درخواست وجه از کارجو',
  unrelated_documents: 'درخواست مدرک نامرتبط',
  impersonation: 'جعل هویت یا نام مرکز',
  other: 'سایر موارد',
};

const marketListingReasonLabels: Record<MarketListingReportQueueItem['reasonCode'], string> = {
  misleading_information: 'اطلاعات یا تصاویر گمراه‌کننده',
  unsafe_equipment: 'ایمنی یا وضعیت فنی مشکوک',
  suspected_counterfeit: 'اصالت یا هویت تجاری مشکوک',
  ownership_or_authority: 'مالکیت یا اختیار واگذاری نامشخص',
  space_use_or_license: 'کاربری یا مجوز فضای درمانی نامعتبر',
  privacy_violation: 'نقض حریم خصوصی یا نشانی دقیق',
  payment_request: 'درخواست پرداخت مشکوک',
  other: 'سایر موارد',
};

function mapAbuseReports(workspace: AbuseReportWorkspace): QueueItem[] {
  return workspace.reports.map((item) => ({
    id: item.id,
    title: abuseReasonLabels[item.reasonCode],
    subtitle: `${item.targetTitle} · ${item.organizationName}`,
    time: persianDate(item.createdAt),
    priority: item.priority,
    status: 'pending',
    statusLabel: item.priority === 'urgent' ? 'باز و فوری' : 'باز',
    facts: [
      ['دلیل', abuseReasonLabels[item.reasonCode]],
      ['گزارش‌دهنده', item.reporterUserId],
      ['مرکز', item.organizationName],
      ['پیام مرتبط', item.messageId ? 'یک پیام مشخص' : 'ندارد'],
    ],
    note: item.details ?? 'توضیح تکمیلی ثبت نشده است؛ فقط داده‌های ضروری همین هدف بررسی می‌شوند.',
    updatedAt: item.updatedAt,
    reportSource: 'application',
  }));
}

function mapMarketMessageReports(reports: MarketMessageReportQueueItem[]): QueueItem[] {
  return reports.map((item) => ({
    id: item.id,
    title: abuseReasonLabels[item.reasonCode],
    subtitle: `پیام بازار ${item.listingKind === 'equipment' ? 'تجهیزات' : 'فضا'} · ${item.listingTitle}`,
    time: persianDate(item.createdAt),
    priority: item.priority,
    status: 'pending',
    statusLabel: item.priority === 'urgent' ? 'باز و فوری' : 'باز',
    facts: [['دلیل', abuseReasonLabels[item.reasonCode]], ['گزارش‌دهنده', item.reporterUserId], ['بازار', item.listingKind === 'equipment' ? 'تجهیزات' : 'فضای درمانی'], ['پیام مرتبط', 'یک پیام مشخص']],
    note: item.details ?? 'توضیح تکمیلی ثبت نشده است؛ فقط همان پیام علامت‌خورده قابل مشاهده است.',
    updatedAt: item.updatedAt,
    reportSource: 'market_message',
  }));
}

function mapMarketListingReports(workspace: MarketListingReportWorkspace): QueueItem[] {
  return workspace.reports.map((item) => ({
    id: item.id,
    title: marketListingReasonLabels[item.reasonCode],
    subtitle: `آگهی بازار ${item.listingKind === 'equipment' ? 'تجهیزات' : 'فضا'} · ${item.listingTitle}`,
    time: persianDate(item.createdAt),
    priority: item.priority,
    status: 'pending',
    statusLabel: item.priority === 'urgent' ? 'باز و فوری' : 'باز',
    facts: [
      ['دلیل', marketListingReasonLabels[item.reasonCode]],
      ['گزارش‌دهنده', item.reporterUserId],
      ['نوع بازار', item.listingKind === 'equipment' ? 'تجهیزات پزشکی' : 'فضای درمانی'],
      ['موقعیت عمومی', `${item.cityName}${item.district ? ` · ${item.district}` : ''}`],
    ],
    note: item.details ?? 'توضیح تکمیلی ثبت نشده است؛ فقط اطلاعات عمومی همین آگهی در صف قرار دارد.',
    updatedAt: item.updatedAt,
    reportSource: 'market_listing',
  }));
}

const credentialTypeLabels: Record<AdminCredentialQueueItem['type'], string> = {
  professional_license: 'مجوز حرفه‌ای',
  degree: 'مدرک تحصیلی',
  plan_completion: 'پایان طرح',
  other: 'سایر مدرک حرفه‌ای',
};

function mapCredentialQueue(workspace: AdminCredentialWorkspace): QueueItem[] {
  return workspace.credentials.map((item) => ({
    id: item.id,
    title: item.label,
    subtitle: `${item.candidateLabel} · ${credentialTypeLabels[item.type]}`,
    time: persianDate(item.submittedAt),
    priority: 'normal',
    status: 'pending',
    statusLabel: 'در انتظار بررسی',
    facts: [
      ['نوع مدرک', credentialTypeLabels[item.type]],
      ['شماره مجوز', item.maskedLicenseNumber ?? 'ثبت نشده'],
      ['فرمت فایل', item.evidenceContentType === 'application/pdf' ? 'PDF' : item.evidenceContentType === 'image/png' ? 'PNG' : 'JPEG'],
      ['اعتبار', item.expiresOn ?? 'بدون تاریخ انقضا'],
    ],
    note: 'صف فقط فراداده و شماره ماسک‌شده را نشان می‌دهد. فایل با بلیت یک‌بارمصرف دریافت و هر دسترسی ثبت می‌شود.',
    updatedAt: item.updatedAt,
  }));
}

function mapMarketQueue(items: AdminMarketQueueItem[]): QueueItem[] {
  return items.map((item) => ({
    id: item.id,
    title: item.title,
    subtitle: `${item.sellerType} · ${item.cityName}${item.district ? `، ${item.district}` : ''}`,
    time: persianDate(item.submittedAt),
    priority: item.files.length ? 'normal' : 'high',
    status: 'pending',
    statusLabel: 'در انتظار بررسی',
    facts: [
      ['دسته', item.category],
      [item.kind === 'equipment' ? 'برند و مدل' : 'نوع و متراژ', item.primaryDetail],
      [item.kind === 'equipment' ? 'وضعیت' : 'واگذاری', item.secondaryDetail],
      ['قیمت', item.priceText ?? 'توافقی'],
      ['فایل خصوصی', `${item.files.length.toLocaleString('fa-IR')} مورد`],
      ...(item.kind === 'space' ? [['موقعیت', item.showApproximateLocation ? 'عمومی تقریبی' : 'بدون نقشه عمومی'] as [string, string]] : []),
    ],
    note: item.kind === 'equipment'
      ? 'هویت فروشنده، اصالت، سلامت، سرویس و اختیار فروش باید بیرون از ادعای متنی بررسی شوند.'
      : `کاربری حرفه‌ای و اختیار واگذاری باید بررسی شوند؛ ${item.hasPrivateLocation ? 'موقعیت دقیق خصوصی ثبت شده اما در این صف عمومی نمایش داده نمی‌شود.' : 'موقعیت دقیق خصوصی ثبت نشده است.'}`,
    updatedAt: item.updatedAt,
    files: item.files,
  }));
}

export default function AdminDashboard({ account, activeTab, onTabChange, onExit, onSwitchRole, onSignOut }: AdminDashboardProps) {
  const isOperational = account.mode === 'operational';
  const [jobs, setJobs] = useState<QueueItem[]>(() => isOperational ? [] : initialJobs);
  const [organizations, setOrganizations] = useState<QueueItem[]>(() => isOperational ? [] : initialOrganizations);
  const [credentials, setCredentials] = useState<QueueItem[]>(() => isOperational ? [] : initialCredentials);
  const [equipmentCases, setEquipmentCases] = useState<QueueItem[]>(() => isOperational ? [] : initialEquipmentCases);
  const [spaceCases, setSpaceCases] = useState<QueueItem[]>(() => isOperational ? [] : initialSpaceCases);
  const [reports, setReports] = useState<QueueItem[]>(() => isOperational ? [] : initialReports);
  const [auditEntries, setAuditEntries] = useState<AuditEntry[]>(() => isOperational ? [] : initialAudit);
  const [entitlements, setEntitlements] = useState<AdminEntitlementView[]>([]);
  const [entitlementOrganizations, setEntitlementOrganizations] = useState<AdminOrganizationOption[]>([]);
  const [pilotReadiness, setPilotReadiness] = useState<PilotReadinessView | null>(null);
  const [retentionPreview, setRetentionPreview] = useState<RetentionPreviewView | null>(null);
  const [capabilities, setCapabilities] = useState({ canReviewJobs: false, canReviewOrganizations: false, canGrantEntitlements: false, canResolveAbuseReports: false, canReviewCredentials: false, canReviewMarketplace: false });
  const [operationalState, setOperationalState] = useState<'idle' | 'loading' | 'ready' | 'error'>(() => isOperational ? 'loading' : 'idle');
  const [entitlementDraft, setEntitlementDraft] = useState<{ organizationId: string; type: AdminEntitlementType; quantity: number; endsAt: string; reason: string }>({ organizationId: '', type: 'active_job_slot', quantity: 1, endsAt: '', reason: '' });
  const [entitlementSubmitting, setEntitlementSubmitting] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Record<QueueType, string>>({ job: 'job-401', equipment: 'equipment-301', space: 'space-501', organization: 'org-201', credential: 'cred-701', report: 'report-901' });
  const [pendingAction, setPendingAction] = useState<{ type: QueueType; item: QueueItem; action: string } | null>(null);
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [messageVisible, setMessageVisible] = useState(false);
  const [reportDetail, setReportDetail] = useState<AbuseReportDetail | MarketMessageReportDetail | null>(null);
  const [messageAccessState, setMessageAccessState] = useState<'idle' | 'loading' | 'error'>('idle');
  const [credentialDownloadingId, setCredentialDownloadingId] = useState<string | null>(null);
  const [marketDownloadingId, setMarketDownloadingId] = useState<string | null>(null);
  const [notice, setNotice] = useState('');
  const [mobileNavigationOpen, setMobileNavigationOpen] = useState(false);
  const actionDialogRef = useModalFocus<HTMLFormElement>(() => setPendingAction(null), Boolean(pendingAction));
  const mobileNavigationRef = useModalFocus<HTMLElement>(() => setMobileNavigationOpen(false), mobileNavigationOpen);

  function applyOperationalWorkspace(workspace: OperationalAdminWorkspace) {
    const mapped = mapOperationalWorkspace(workspace);
    setJobs(mapped.jobs);
    setOrganizations(mapped.organizations);
    setAuditEntries(mapped.audit);
    setEntitlements(workspace.entitlements);
    setEntitlementOrganizations(workspace.entitlementOrganizations);
    setCapabilities(workspace.capabilities);
    setEntitlementDraft((current) => ({
      ...current,
      organizationId: current.organizationId || workspace.entitlementOrganizations[0]?.id || '',
    }));
    setOperationalState('ready');
  }

  function applyAbuseReportWorkspace(workspace: AbuseReportWorkspace) {
    setReports((current) => [...mapAbuseReports(workspace), ...current.filter((item) => item.reportSource !== 'application')]);
  }

  function applyCredentialWorkspace(workspace: AdminCredentialWorkspace) {
    setCredentials(mapCredentialQueue(workspace));
  }

  function applyMarketWorkspace(workspace: AdminMarketWorkspace) {
    setEquipmentCases(mapMarketQueue(workspace.equipment));
    setSpaceCases(mapMarketQueue(workspace.spaces));
  }

  useEffect(() => {
    if (!isOperational) return;
    const controller = new AbortController();
    fetch('/api/v1/admin/workspace', { cache: 'no-store', signal: controller.signal, headers: { Accept: 'application/json' } })
      .then(async (response) => {
        if (!response.ok) throw new Error('admin workspace unavailable');
        const workspaceResult = await response.json() as ApiSuccess<OperationalAdminWorkspace>;
        const [reportsResult, marketMessageReportsResult, marketListingReportsResult, credentialsResult, marketResult, readinessResult, retentionResult] = await Promise.all([
          workspaceResult.data.capabilities.canResolveAbuseReports
            ? fetch('/api/v1/admin/reports', { cache: 'no-store', signal: controller.signal, headers: { Accept: 'application/json' } }).then(async (result) => {
              if (!result.ok) throw new Error('report queue unavailable');
              return result.json() as Promise<ApiSuccess<AbuseReportWorkspace>>;
            })
            : Promise.resolve({ data: { reports: [] } } as ApiSuccess<AbuseReportWorkspace>),
          workspaceResult.data.capabilities.canResolveAbuseReports
            ? fetch('/api/v1/admin/market-message-reports', { cache: 'no-store', signal: controller.signal, headers: { Accept: 'application/json' } }).then(async (result) => {
              if (!result.ok) throw new Error('market report queue unavailable');
              return result.json() as Promise<ApiSuccess<{ reports: MarketMessageReportQueueItem[] }>>;
            })
            : Promise.resolve({ data: { reports: [] } } as ApiSuccess<{ reports: MarketMessageReportQueueItem[] }>),
          workspaceResult.data.capabilities.canResolveAbuseReports
            ? fetch('/api/v1/admin/market-listing-reports', { cache: 'no-store', signal: controller.signal, headers: { Accept: 'application/json' } }).then(async (result) => {
              if (!result.ok) throw new Error('market listing report queue unavailable');
              return result.json() as Promise<ApiSuccess<MarketListingReportWorkspace>>;
            })
            : Promise.resolve({ data: { reports: [] } } as ApiSuccess<MarketListingReportWorkspace>),
          workspaceResult.data.capabilities.canReviewCredentials
            ? fetch('/api/v1/admin/credentials', { cache: 'no-store', signal: controller.signal, headers: { Accept: 'application/json' } }).then(async (result) => {
              if (!result.ok) throw new Error('credential queue unavailable');
              return result.json() as Promise<ApiSuccess<AdminCredentialWorkspace>>;
            })
            : Promise.resolve({ data: { credentials: [] } } as ApiSuccess<AdminCredentialWorkspace>),
          workspaceResult.data.capabilities.canReviewMarketplace
            ? fetch('/api/v1/admin/market-listings', { cache: 'no-store', signal: controller.signal, headers: { Accept: 'application/json' } }).then(async (result) => {
              if (!result.ok) throw new Error('market queue unavailable');
              return result.json() as Promise<ApiSuccess<AdminMarketWorkspace>>;
            })
            : Promise.resolve({ data: { equipment: [], spaces: [] } } as ApiSuccess<AdminMarketWorkspace>),
          workspaceResult.data.capabilities.canGrantEntitlements
            ? fetch('/api/v1/admin/pilot-readiness', { cache: 'no-store', signal: controller.signal, headers: { Accept: 'application/json' } }).then(async (result) => {
              if (!result.ok) return { data: null } as ApiSuccess<PilotReadinessView | null>;
              return result.json() as Promise<ApiSuccess<PilotReadinessView>>;
            })
            : Promise.resolve({ data: null } as ApiSuccess<PilotReadinessView | null>),
          workspaceResult.data.capabilities.canGrantEntitlements
            ? fetch('/api/v1/admin/retention-preview', { cache: 'no-store', signal: controller.signal, headers: { Accept: 'application/json' } }).then(async (result) => {
              if (!result.ok) return { data: null } as ApiSuccess<RetentionPreviewView | null>;
              return result.json() as Promise<ApiSuccess<RetentionPreviewView>>;
            })
            : Promise.resolve({ data: null } as ApiSuccess<RetentionPreviewView | null>),
        ]);
        return { workspaceResult, reportsResult, marketMessageReportsResult, marketListingReportsResult, credentialsResult, marketResult, readinessResult, retentionResult };
      })
      .then(({ workspaceResult, reportsResult, marketMessageReportsResult, marketListingReportsResult, credentialsResult, marketResult, readinessResult, retentionResult }) => {
        applyOperationalWorkspace(workspaceResult.data);
        setReports([...mapAbuseReports(reportsResult.data), ...mapMarketMessageReports(marketMessageReportsResult.data.reports), ...mapMarketListingReports(marketListingReportsResult.data)]);
        applyCredentialWorkspace(credentialsResult.data);
        applyMarketWorkspace(marketResult.data);
        setPilotReadiness(readinessResult.data);
        setRetentionPreview(retentionResult.data);
      })
      .catch((cause: unknown) => {
        if (!(cause instanceof DOMException && cause.name === 'AbortError')) setOperationalState('error');
      });
    return () => controller.abort();
  }, [isOperational]);

  const queueMap = useMemo(() => ({ job: jobs, equipment: equipmentCases, space: spaceCases, organization: organizations, credential: credentials, report: reports }), [credentials, equipmentCases, jobs, organizations, reports, spaceCases]);
  const pendingCount = Object.values(queueMap).flat().filter((item) => item.status === 'pending').length;

  function updateQueue(type: QueueType, updater: (items: QueueItem[]) => QueueItem[]) {
    if (type === 'job') setJobs(updater);
    if (type === 'equipment') setEquipmentCases(updater);
    if (type === 'space') setSpaceCases(updater);
    if (type === 'organization') setOrganizations(updater);
    if (type === 'credential') setCredentials(updater);
    if (type === 'report') setReports(updater);
  }

  function beginAction(type: QueueType, item: QueueItem, action: string) {
    setReason('');
    setError('');
    setPendingAction({ type, item, action });
  }

  async function toggleReportMessage(item: QueueItem) {
    if (!isOperational) {
      setMessageVisible((visible) => !visible);
      return;
    }
    if (messageVisible && reportDetail?.id === item.id) {
      setMessageVisible(false);
      setReportDetail(null);
      return;
    }
    setMessageVisible(true);
    setMessageAccessState('loading');
    setReportDetail(null);
    try {
      const response = await fetch(item.reportSource === 'market_message' ? `/api/v1/admin/market-message-reports/${encodeURIComponent(item.id)}` : `/api/v1/admin/reports/${encodeURIComponent(item.id)}`, { cache: 'no-store', headers: { Accept: 'application/json' } });
      const result = await response.json() as ApiSuccess<AbuseReportDetail | MarketMessageReportDetail> | { error?: { message?: string } };
      if (!response.ok || !('data' in result)) throw new Error('error' in result ? result.error?.message : 'دریافت پیام ممکن نشد.');
      setReportDetail(result.data);
      setMessageAccessState('idle');
    } catch (cause) {
      setMessageAccessState('error');
      setError(cause instanceof Error ? cause.message : 'دریافت پیام ممکن نشد.');
    }
  }

  async function downloadCredentialEvidence(item: QueueItem) {
    if (!isOperational) {
      setNotice('فایل این پرونده ساختگی است و مدرک واقعی ندارد.');
      return;
    }
    setCredentialDownloadingId(item.id);
    setNotice('در حال ساخت بلیت یک‌بارمصرف مدرک…');
    try {
      await downloadPrivateResource({ resourceType: 'credential_evidence', resourceId: item.id });
      setNotice('دریافت مدرک آغاز شد و رویداد دسترسی آن ثبت می‌شود.');
    } catch (cause) {
      setNotice(cause instanceof Error ? cause.message : 'دریافت مدرک ممکن نشد.');
    } finally {
      setCredentialDownloadingId(null);
    }
  }

  async function downloadMarketFile(file: AdminMarketFileView) {
    if (!isOperational) {
      setNotice('فایل این پرونده ساختگی است و دریافت واقعی ندارد.');
      return;
    }
    setMarketDownloadingId(file.id);
    setNotice('در حال ساخت بلیت یک‌بارمصرف فایل بازار…');
    try {
      await downloadPrivateResource({ resourceType: 'market_listing_file', resourceId: file.id });
      setNotice('دریافت فایل آغاز شد و رویداد دسترسی آن ثبت می‌شود.');
    } catch (cause) {
      setNotice(cause instanceof Error ? cause.message : 'دریافت فایل ممکن نشد.');
    } finally {
      setMarketDownloadingId(null);
    }
  }

  async function confirmAction(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!pendingAction) return;
    if (reason.trim().length < 8) {
      setError('دلیل اقدام را با حداقل ۸ نویسه ثبت کنید.');
      return;
    }
    const config = actions[pendingAction.action];
    if (isOperational) {
      if (!pendingAction.item.updatedAt) {
        setError('این صف هنوز به عملیات پایدار متصل نشده است.');
        return;
      }
      if (pendingAction.type === 'report') {
        if (pendingAction.item.reportSource === 'market_message') {
          try {
            const response = await fetch(`/api/v1/admin/market-message-reports/${encodeURIComponent(pendingAction.item.id)}/actions`, {
              method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
              body: JSON.stringify({ action: 'close', reason: reason.trim(), expectedUpdatedAt: pendingAction.item.updatedAt }),
            });
            const result = await response.json() as ApiSuccess<{ reports: MarketMessageReportQueueItem[] }> | { error?: { message?: string } };
            if (!response.ok || !('data' in result)) throw new Error('error' in result ? result.error?.message : 'ثبت اقدام ممکن نشد.');
            setReports((current) => [...current.filter((item) => item.reportSource !== 'market_message'), ...mapMarketMessageReports(result.data.reports)]);
            setMessageVisible(false); setReportDetail(null); setPendingAction(null);
            setNotice('گزارش پیام بازار با دلیل و سابقه دسترسی بسته شد.');
          } catch (cause) { setError(cause instanceof Error ? cause.message : 'ثبت اقدام ممکن نشد.'); }
          return;
        }
        if (pendingAction.item.reportSource === 'market_listing') {
          try {
            const response = await fetch(`/api/v1/admin/market-listing-reports/${encodeURIComponent(pendingAction.item.id)}/actions`, {
              method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
              body: JSON.stringify({ action: pendingAction.action === 'hide' ? 'hide_listing' : 'close', reason: reason.trim(), expectedUpdatedAt: pendingAction.item.updatedAt }),
            });
            const result = await response.json() as ApiSuccess<MarketListingReportWorkspace> | { error?: { message?: string } };
            if (!response.ok || !('data' in result)) throw new Error('error' in result ? result.error?.message : 'ثبت اقدام ممکن نشد.');
            setReports((current) => [...current.filter((item) => item.reportSource !== 'market_listing'), ...mapMarketListingReports(result.data)]);
            setMessageVisible(false); setReportDetail(null); setPendingAction(null);
            setNotice(pendingAction.action === 'hide' ? 'آگهی بازار مخفی و گزارش با دلیل و سابقه حسابرسی بسته شد.' : 'گزارش آگهی بازار با دلیل و سابقه حسابرسی بسته شد.');
          } catch (cause) { setError(cause instanceof Error ? cause.message : 'ثبت اقدام ممکن نشد.'); }
          return;
        }
        const reportAction = pendingAction.action === 'hide' ? 'hide_job' : pendingAction.action === 'suspend' ? 'suspend_organization' : 'close';
        try {
          const response = await fetch(`/api/v1/admin/reports/${encodeURIComponent(pendingAction.item.id)}/actions`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
            body: JSON.stringify({ action: reportAction, reason: reason.trim(), expectedUpdatedAt: pendingAction.item.updatedAt }),
          });
          const result = await response.json() as ApiSuccess<AbuseReportWorkspace> | { error?: { message?: string } };
          if (!response.ok || !('data' in result)) throw new Error('error' in result ? result.error?.message : 'ثبت اقدام ممکن نشد.');
          applyAbuseReportWorkspace(result.data);
          setMessageVisible(false);
          setReportDetail(null);
          setNotice(`اقدام «${config.label}» با دلیل و سابقه دسترسی پایدار ثبت شد.`);
          setPendingAction(null);
          const workspaceResponse = await fetch('/api/v1/admin/workspace', { cache: 'no-store', headers: { Accept: 'application/json' } });
          if (workspaceResponse.ok) {
            const workspaceResult = await workspaceResponse.json() as ApiSuccess<OperationalAdminWorkspace>;
            applyOperationalWorkspace(workspaceResult.data);
          }
        } catch (cause) {
          setError(cause instanceof Error ? cause.message : 'ثبت اقدام ممکن نشد.');
        }
        return;
      }
      if (pendingAction.type === 'credential') {
        const action = pendingAction.action === 'changes' ? 'request_changes' : pendingAction.action;
        try {
          const response = await fetch(`/api/v1/admin/credentials/${encodeURIComponent(pendingAction.item.id)}/actions`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
            body: JSON.stringify({ action, reason: reason.trim(), expectedUpdatedAt: pendingAction.item.updatedAt }),
          });
          const result = await response.json() as ApiSuccess<AdminCredentialWorkspace> | { error?: { message?: string } };
          if (!response.ok || !('data' in result)) throw new Error('error' in result ? result.error?.message : 'ثبت بررسی مدرک ممکن نشد.');
          applyCredentialWorkspace(result.data);
          setNotice(`اقدام «${config.label}» با عامل، دلیل و نسخه رکورد ثبت شد.`);
          setPendingAction(null);
        } catch (cause) {
          setError(cause instanceof Error ? cause.message : 'ثبت بررسی مدرک ممکن نشد.');
        }
        return;
      }
      if (pendingAction.type === 'equipment' || pendingAction.type === 'space') {
        const action = pendingAction.action === 'changes' ? 'request_changes' : pendingAction.action;
        try {
          const response = await fetch(`/api/v1/admin/market-listings/${encodeURIComponent(pendingAction.item.id)}/actions`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
            body: JSON.stringify({ action, reason: reason.trim(), expectedUpdatedAt: pendingAction.item.updatedAt }),
          });
          const result = await response.json() as ApiSuccess<AdminMarketWorkspace> | { error?: { message?: string } };
          if (!response.ok || !('data' in result)) throw new Error('error' in result ? result.error?.message : 'ثبت بررسی بازار ممکن نشد.');
          applyMarketWorkspace(result.data);
          setNotice(`اقدام «${config.label}» با عامل، دلیل و نسخه رکورد ثبت شد.`);
          setPendingAction(null);
        } catch (cause) {
          setError(cause instanceof Error ? cause.message : 'ثبت بررسی بازار ممکن نشد.');
        }
        return;
      }
      if (pendingAction.type !== 'job' && pendingAction.type !== 'organization') {
        setError('این صف هنوز به عملیات پایدار متصل نشده است.');
        return;
      }
      const action = pendingAction.action === 'changes' ? 'request_changes' : pendingAction.action;
      const path = pendingAction.type === 'job'
        ? `/api/v1/admin/jobs/${encodeURIComponent(pendingAction.item.id)}/moderation`
        : `/api/v1/admin/organizations/${encodeURIComponent(pendingAction.item.id)}/moderation`;
      try {
        const response = await fetch(path, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify({ action, reason: reason.trim(), expectedUpdatedAt: pendingAction.item.updatedAt }),
        });
        const result = await response.json() as ApiSuccess<OperationalAdminWorkspace> | { error?: { message?: string } };
        if (!response.ok || !('data' in result)) throw new Error('error' in result ? result.error?.message : 'ثبت اقدام ممکن نشد.');
        applyOperationalWorkspace(result.data);
        setNotice(`اقدام «${config.label}» با دلیل و سابقه حسابرسی پایدار ثبت شد.`);
        setPendingAction(null);
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : 'ثبت اقدام ممکن نشد.');
      }
      return;
    }
    updateQueue(pendingAction.type, (items) => items.map((item) => item.id === pendingAction.item.id ? { ...item, status: config.status, statusLabel: config.statusLabel } : item));
    setAuditEntries((current) => [{ id: `a-${Date.now()}`, action: config.label, target: pendingAction.item.title, reason: reason.trim(), time: 'همین حالا' }, ...current]);
    setNotice(`اقدام «${config.label}» فقط در این پیش‌نمایش ثبت شد.`);
    setPendingAction(null);
  }

  async function grantEntitlement(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!isOperational || !capabilities.canGrantEntitlements) return;
    if (!entitlementDraft.organizationId || entitlementDraft.reason.trim().length < 8) {
      setNotice('مرکز و دلیل حداقل ۸ نویسه‌ای برای اعطای سهمیه لازم‌اند.');
      return;
    }
    setEntitlementSubmitting(true);
    try {
      const response = await fetch(`/api/v1/admin/organizations/${encodeURIComponent(entitlementDraft.organizationId)}/entitlements`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
          type: entitlementDraft.type,
          quantity: entitlementDraft.quantity,
          ...(entitlementDraft.endsAt ? { endsAt: new Date(`${entitlementDraft.endsAt}T23:59:59`).toISOString() } : {}),
          reason: entitlementDraft.reason.trim(),
        }),
      });
      const result = await response.json() as ApiSuccess<OperationalAdminWorkspace> | { error?: { message?: string } };
      if (!response.ok || !('data' in result)) throw new Error('error' in result ? result.error?.message : 'اعطای سهمیه ممکن نشد.');
      applyOperationalWorkspace(result.data);
      setEntitlementDraft((current) => ({ ...current, quantity: 1, endsAt: '', reason: '' }));
      setNotice('سهمیه با عامل، دلیل و تاریخ انقضا ثبت شد.');
    } catch (cause) {
      setNotice(cause instanceof Error ? cause.message : 'اعطای سهمیه ممکن نشد.');
    } finally {
      setEntitlementSubmitting(false);
    }
  }

  async function revokeEntitlement(entitlement: AdminEntitlementView) {
    const reason = window.prompt('دلیل لغو سهمیه را با حداقل ۸ نویسه وارد کنید:')?.trim() ?? '';
    if (reason.length < 8) {
      setNotice('لغو سهمیه بدون دلیل حداقل ۸ نویسه‌ای انجام نشد.');
      return;
    }
    try {
      const response = await fetch(`/api/v1/admin/organizations/${encodeURIComponent(entitlement.organizationId)}/entitlements/${encodeURIComponent(entitlement.id)}`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ reason }),
      });
      const result = await response.json() as ApiSuccess<OperationalAdminWorkspace> | { error?: { message?: string } };
      if (!response.ok || !('data' in result)) throw new Error('error' in result ? result.error?.message : 'لغو سهمیه ممکن نشد.');
      applyOperationalWorkspace(result.data);
      setNotice('سهمیه لغو و سابقه آن ثبت شد.');
    } catch (cause) {
      setNotice(cause instanceof Error ? cause.message : 'لغو سهمیه ممکن نشد.');
    }
  }

  function renderQueue({ type, title, description, items, availableActions }: { type: QueueType; title: string; description: string; items: QueueItem[]; availableActions: string[] }) {
    const selected = items.find((item) => item.id === selectedIds[type]) ?? items[0];
    return (
      <div className="dashboard-view">
        <div className="dashboard-page-head"><div><p>صف عملیاتی مستقل</p><h1>{title}</h1><small>{description}</small></div><span className="admin-queue-count">{items.filter((item) => item.status === 'pending').length.toLocaleString('fa-IR')} مورد باز</span></div>
        <div className="admin-demo-warning"><span>{isOperational ? '✓' : '!'}</span><p><strong>{isOperational ? 'این صف از داده عملیاتی خوانده می‌شود.' : 'این پنل فقط پیش‌نمایش است.'}</strong> {isOperational ? 'هر اقدام با کنترل سطح دسترسی، نسخه رکورد، دلیل و سابقه حسابرسی ثبت می‌شود.' : 'تمام پرونده‌ها ساختگی‌اند و هیچ اقدام واقعی انجام نمی‌شود.'}</p></div>
        <div className="admin-review-layout">
          <div className="admin-case-list">
            {items.length === 0 && <div className="admin-empty-state" role="status">{isOperational && operationalState === 'loading' ? 'در حال دریافت صف…' : isOperational && operationalState === 'error' ? 'دریافت صف ممکن نشد.' : 'پرونده بازی در این صف وجود ندارد.'}</div>}
            {items.map((item) => <button key={item.id} className={selected?.id === item.id ? 'selected' : ''} type="button" onClick={() => { setSelectedIds((current) => ({ ...current, [type]: item.id })); setMessageVisible(false); setReportDetail(null); setMessageAccessState('idle'); }}><div><span className={`admin-priority ${item.priority}`}>{priorityLabel(item.priority)}</span><span className={`admin-case-status ${item.status}`}>{item.statusLabel}</span></div><strong>{item.title}</strong><small>{item.subtitle}</small><time>{item.time}</time></button>)}
          </div>
          {selected && <article className="admin-case-detail">
            <div className="admin-case-detail-head"><div><span className={`admin-priority ${selected.priority}`}>{priorityLabel(selected.priority)}</span><h2>{selected.title}</h2><p>{selected.subtitle}</p></div><span className={`admin-case-status ${selected.status}`}>{selected.statusLabel}</span></div>
            <dl className="admin-case-facts">{selected.facts.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
            <div className="admin-review-note"><strong>یادداشت بررسی</strong><p>{selected.note}</p></div>
            {type === 'credential' && <div className="admin-protected-file"><span>مد</span><div><strong>{isOperational ? 'فایل خصوصی و کنترل‌شده' : 'فایل مدرک در پیش‌نمایش موجود نیست'}</strong><small>{isOperational ? 'بلیت فقط پنج دقیقه و یک بار اعتبار دارد؛ هر دریافت ثبت می‌شود.' : 'نسخه عملیاتی از لینک زمان‌دار و ثبت دسترسی استفاده می‌کند.'}</small></div><button type="button" disabled={credentialDownloadingId === selected.id} onClick={() => void downloadCredentialEvidence(selected)}>{credentialDownloadingId === selected.id ? 'در حال آماده‌سازی…' : 'دریافت امن فایل'}</button></div>}
            {(type === 'equipment' || type === 'space') && <div className="admin-market-files"><div><strong>فایل‌های خصوصی آگهی</strong><small>فقط برای همین پرونده باز و هر دریافت ثبت می‌شود.</small></div>{selected.files?.length ? <div>{selected.files.map((file) => <button key={file.id} type="button" disabled={marketDownloadingId === file.id} onClick={() => void downloadMarketFile(file)}><span>{file.purpose === 'market_listing_image' ? 'تصویر' : 'سند'}</span><b>{file.filename}</b><small>{marketDownloadingId === file.id ? 'در حال آماده‌سازی…' : 'دریافت امن'}</small></button>)}</div> : <p>فایل خصوصی برای این پرونده ثبت نشده است.</p>}</div>}
            {type === 'report' && selected.reportSource === 'market_listing' ? <div className="admin-message-access"><div><strong>زمینه عمومی آگهی بازار</strong><p>این صف فقط عنوان، نوع بازار، شهر عمومی، دلیل و توضیح گزارش را دارد؛ شماره تماس، نشانی خصوصی و گفت‌وگوها وارد آن نمی‌شوند.</p></div></div> : type === 'report' && <div className="admin-message-access"><div><strong>دسترسی محدود به پیام گزارش‌شده</strong><p>صف گزارش هیچ متن پیامی ندارد؛ این درخواست فقط همان شناسه پیوندخورده را دریافت و دسترسی را ثبت می‌کند.</p></div><button type="button" onClick={() => void toggleReportMessage(selected)}>{messageVisible ? 'بستن جزئیات محدود' : 'مشاهده مورد پیوندخورده'}</button>{messageVisible && (isOperational ? messageAccessState === 'loading' ? <blockquote><p>در حال دریافت همان مورد گزارش‌شده…</p></blockquote> : reportDetail?.exactMessage ? <blockquote><span>پیام دقیقاً پیوندخورده</span><p>«{reportDetail.exactMessage.body}»</p><small>{reportDetail.exactMessage.senderRole === 'candidate' ? 'فرستنده: کارجو' : reportDetail.exactMessage.senderRole === 'employer' ? 'فرستنده: مرکز' : reportDetail.exactMessage.senderRole === 'owner' ? 'فرستنده: مالک آگهی' : 'فرستنده: علاقه‌مند'} · {persianDate(reportDetail.exactMessage.createdAt)} · دسترسی ثبت شد</small></blockquote> : <blockquote><span>بدون محتوای پیام</span><p>{messageAccessState === 'error' ? 'دریافت مورد ممکن نشد.' : 'این گزارش روی آگهی ثبت شده و به هیچ پیام خصوصی پیوند ندارد.'}</p></blockquote> : <blockquote><span>پیام نمونه علامت‌خورده</span><p>«برای ادامه فرایند، لطفاً مدرکی خارج از شرایط آگهی ارسال کنید.»</p><small>متن ساختگی برای نمایش کنترل دسترسی</small></blockquote>)}</div>}
            <div className="admin-case-actions">{availableActions.filter((action) => {
              if (type !== 'report') return true;
              if (selected.reportSource === 'market_message') return action === 'close';
              if (selected.reportSource === 'market_listing') return action === 'close' || action === 'hide';
              return true;
            }).map((action) => <button key={action} className={action === 'approve' || action === 'close' ? 'primary' : action === 'reject' || action === 'suspend' || action === 'hide' ? 'danger' : ''} type="button" onClick={() => beginAction(type, selected, action)}>{actions[action].label}</button>)}</div>
          </article>}
        </div>
      </div>
    );
  }

  const stats = [
    { tab: 'jobs' as const, icon: 'briefcase' as const, count: jobs.filter((item) => item.status === 'pending').length, label: 'آگهی منتظر بررسی', color: 'blue' },
    { tab: 'organizations' as const, icon: 'seal-check' as const, count: organizations.filter((item) => item.status === 'pending').length, label: 'مرکز منتظر تأیید', color: 'green' },
    { tab: 'credentials' as const, icon: 'file-text' as const, count: credentials.filter((item) => item.status === 'pending').length, label: 'مدرک حرفه‌ای', color: 'violet' },
    { tab: 'reports' as const, icon: 'warning' as const, count: reports.filter((item) => item.status === 'pending').length, label: 'گزارش باز', color: 'red' },
    { tab: 'market_equipment' as const, icon: 'storefront' as const, count: equipmentCases.filter((item) => item.status === 'pending').length, label: 'تجهیزات بازار', color: 'blue' },
    { tab: 'market_spaces' as const, icon: 'buildings' as const, count: spaceCases.filter((item) => item.status === 'pending').length, label: 'فضاهای درمانی', color: 'green' },
    { tab: 'entitlements' as const, icon: 'ticket' as const, count: entitlements.filter((item) => !item.revokedAt).length, label: 'سهمیه ثبت‌شده', color: 'violet' },
  ];

  return (
    <main className="candidate-dashboard admin-dashboard">
      <a className="skip-link" href="#admin-dashboard-content">پرش به محتوای پنل مدیریت</a>
      <header className="dashboard-topbar admin-topbar">
        <button className="brand dashboard-brand" type="button" onClick={onExit}><span className="brand-mark">+</span><span>کاریابی سلامت</span></button>
        <div className="dashboard-topbar-note"><span className="demo-chip admin-chip">{isOperational ? 'مدیریت عملیاتی' : 'مدیریت آزمایشی'}</span><small>{isOperational ? 'دسترسی بر پایه نقش سمت سرور' : 'بدون دسترسی واقعی'}</small></div>
        <div className="dashboard-top-actions"><button className="dashboard-role-button" type="button" onClick={() => onSwitchRole('candidate')}><UiIcon name="user" size={18} />نقش کارجو</button><button className="dashboard-role-button" type="button" onClick={() => onSwitchRole('employer')}><UiIcon name="buildings" size={18} />نقش کارفرما</button><button className="secondary-button dashboard-jobs-button" type="button" onClick={onExit}><UiIcon name="home" size={18} />مشاهده سایت</button></div>
      </header>
      <div className="dashboard-shell">
        <aside className="dashboard-sidebar admin-sidebar">
          <div className="candidate-mini-profile"><span className="candidate-avatar admin-avatar">مد</span><div><strong>{isOperational ? 'حساب کارکنان' : 'مدیر آزمایشی'}</strong><small>{isOperational ? account.staffRoles?.join(' · ') : 'پیش‌نمایش عملیات و اعتماد'}</small></div></div>
          <AdminNav activeTab={activeTab} onTabChange={onTabChange} />
          <div className="admin-security-note"><span><UiIcon name="shield-check" size={19} /></span><div><strong>{isOperational ? 'دسترسی ثبت و محدود می‌شود' : 'داده واقعی وجود ندارد'}</strong><small>{isOperational ? 'صف‌ها بر اساس قابلیت کارکنان فیلتر می‌شوند.' : 'دسترسی‌ها فقط شبیه‌سازی می‌شوند.'}</small></div></div>
          <button className="dashboard-signout" type="button" onClick={onSignOut}><UiIcon name="sign-out" size={18} />{isOperational ? 'خروج از حساب' : 'خروج از پیش‌نمایش'}</button>
        </aside>
        <section id="admin-dashboard-content" className="dashboard-content" tabIndex={-1}>
          {activeTab === 'overview' && <div className="dashboard-view">
            <div className="dashboard-page-head"><div><p>عملیات امروز</p><h1>صف‌های بررسی را بدون ازدحام مدیریت کنید</h1></div><span className="admin-queue-count">{pendingCount.toLocaleString('fa-IR')} پرونده باز</span></div>
            <div className="admin-demo-warning"><span>{isOperational ? '✓' : '!'}</span><p><strong>{isOperational ? operationalState === 'loading' ? 'در حال دریافت داده عملیاتی…' : operationalState === 'error' ? 'دریافت داده عملیاتی ممکن نشد.' : 'صف‌های آگهی، مرکز، مدارک، بازار سلامت، گزارش تخلف، سهمیه و حسابرسی عملیاتی‌اند.' : 'این پنل فقط پیش‌نمایش است.'}</strong> {isOperational ? 'تجهیزات و فضاهای درمانی با فایل کنترل‌شده و اقدام دلیل‌دار بررسی می‌شوند.' : 'نقش مدیریت واقعی و ثبت سمت سرور فعال نیست.'}</p></div>
            <div className="admin-stat-grid">{stats.map((stat) => <button key={stat.tab} type="button" onClick={() => onTabChange(stat.tab)}><span className={stat.color}><UiIcon name={stat.icon} size={22} /></span><div><strong>{stat.count.toLocaleString('fa-IR')}</strong><small>{stat.label}</small></div><b>مشاهده ←</b></button>)}</div>
            <div className="dashboard-two-column admin-overview-columns">
              <section className="dashboard-panel"><div className="dashboard-panel-head"><div><h2>اولویت‌های فوری</h2><p>پرونده‌های دارای ریسک اعتماد.</p></div></div>{[...reports, ...organizations, ...jobs, ...equipmentCases, ...spaceCases].filter((item) => item.priority !== 'normal' && item.status === 'pending').map((item) => <article className="admin-priority-row" key={item.id}><span className={`admin-priority ${item.priority}`}>{priorityLabel(item.priority)}</span><div><strong>{item.title}</strong><small>{item.subtitle}</small></div><time>{item.time}</time></article>)}</section>
              <section className="dashboard-panel"><div className="dashboard-panel-head"><div><h2>کنترل عملیات</h2><p>نمای خلاصه داده‌های مرجع.</p></div></div><div className="admin-system-list"><article><span>طب</span><div><strong>طبقه‌بندی حرفه‌ها</strong><small>۶ گروه اصلی و معادل‌های انگلیسی</small></div><b>پایدار</b></article><article><span>شه</span><div><strong>استان و شهر</strong><small>داده مرجع کشوری</small></div><b>پایدار</b></article><article><span>سه</span><div><strong>سهمیه کارفرما</strong><small>فعال‌سازی دستی در پایلوت</small></div><b>دستی</b></article></div></section>
            </div>
            <section className="dashboard-panel admin-readiness-panel">
              <div className="dashboard-panel-head"><div><h2>دروازه آمادگی پایلوت</h2><p>{pilotReadiness ? `${pilotReadiness.blockingCount.toLocaleString('fa-IR')} مانع فنی یا سیاستی هنوز باز است.` : 'پایه امن آماده است؛ اتصال ارائه‌دهنده‌ها هنوز فعال نشده است.'}</p></div><span>{pilotReadiness?.readyForPilot ? 'آماده' : 'نیازمند اقدام'}</span></div>
              <div className="admin-readiness-grid">
                {pilotReadiness ? pilotReadiness.gates.map((gate) => <article className={`readiness-${gate.status}`} key={gate.id}><span>{gate.id === 'malware_scanner' ? 'اس' : gate.id === 'retention_policy' ? 'نگ' : gate.id === 'security_review' ? 'ام' : gate.id === 'map_provider' ? 'نق' : 'پی'}</span><div><strong>{gate.label}</strong><small>{gate.detail}</small></div><b>{gate.status === 'ready' ? 'آماده' : gate.status === 'deferred' ? 'موکول‌شده' : 'مانع پایلوت'}</b></article>) : <><article><span>ه‌و</span><div><strong>هویت و نقش‌ها</strong><small>کد یکبارمصرف، نشست امن و دسترسی سمت سرور</small></div><b>پایه آماده</b><em>پیامک در انتظار انتخاب</em></article><article><span>دب</span><div><strong>داده عملیاتی</strong><small>کاربر، مرکز، آگهی، درخواست و نسخه رزومه</small></div><b>طرح آماده</b><em>میزبان ایران در انتظار انتخاب</em></article><article><span>ف‌خ</span><div><strong>فایل خصوصی</strong><small>کنترل نوع و حجم، اسکن و ثبت دسترسی</small></div><b>سیاست آماده</b><em>فضای فایل در انتظار انتخاب</em></article></>}
              </div>
            </section>
            <section className="dashboard-panel admin-retention-panel">
              <div className="dashboard-panel-head"><div><h2>پیش‌نمایش نگهداری داده</h2><p>گزارش جمعی برای تصمیم‌گیری؛ بدون نمایش داده شخصی و بدون اجرای حذف.</p></div><span>فقط خواندنی</span></div>
              {retentionPreview ? <>
                <div className="admin-retention-banner"><span aria-hidden="true"><UiIcon name="shield-check" size={20} /></span><p><strong>حذف خودکار غیرفعال است.</strong> سیاست {retentionPreview.policyVersion} هنوز {retentionPreview.policyStatus === 'approved' ? 'تأییدشده اما در حالت گزارش' : 'پیش‌نویس'} است و رجیستری نگهداری حقوقی پیش از هر اجرای واقعی باید تکمیل شود.</p></div>
                <div className="admin-retention-stats" aria-label="خلاصه پیش‌نمایش نگهداری داده">
                  <article><strong>{retentionPreview.summary.fileReviewCandidates.toLocaleString('fa-IR')}</strong><span>فایل نیازمند بازبینی</span></article>
                  <article><strong>{retentionPreview.summary.protectedReferencedFiles.toLocaleString('fa-IR')}</strong><span>فایل متصل و حفاظت‌شده</span></article>
                  <article><strong>{retentionPreview.summary.expiredTicketRecords.toLocaleString('fa-IR')}</strong><span>رکورد بلیت قدیمی</span></article>
                  <article><strong>{retentionPreview.summary.accountsPastRecoveryWindow.toLocaleString('fa-IR')}</strong><span>حساب پس از مهلت بازیابی</span></article>
                  <article><strong>{retentionPreview.summary.openReportHolds.toLocaleString('fa-IR')}</strong><span>گزارش بازِ مانع پاک‌سازی</span></article>
                </div>
                <div className="admin-retention-layout">
                  <div className="admin-retention-groups">{retentionPreview.groups.map((group) => <article key={group.id} className={group.disposition}><span>{group.count.toLocaleString('fa-IR')}</span><div><strong>{group.label}</strong><small>{group.detail}</small>{group.cutoffAt && <time>مرز بررسی: {persianDate(group.cutoffAt)}</time>}</div><b>{group.disposition === 'preserve' ? 'حفاظت' : 'بازبینی'}</b></article>)}</div>
                  <aside className="admin-retention-safeguards"><h3>قفل‌های ایمنی</h3>{retentionPreview.safeguards.map((item) => <p key={item}><span aria-hidden="true">✓</span>{item}</p>)}</aside>
                </div>
              </> : <div className="admin-empty-state">{isOperational ? operationalState === 'loading' ? 'در حال ساخت گزارش نگهداری…' : 'گزارش نگهداری فقط برای مدیر سیستم قابل مشاهده است.' : 'در حساب عملیاتی مدیر، آمار واقعی بدون نام، شماره یا مسیر فایل نمایش داده می‌شود.'}</div>}
            </section>
          </div>}
          {activeTab === 'jobs' && renderQueue({ type: 'job', title: 'بررسی آگهی‌ها', description: 'کنترل شفافیت، شرایط حرفه‌ای، حقوق و انتشار', items: jobs, availableActions: !isOperational || capabilities.canReviewJobs ? ['approve', 'changes', 'hide', 'reject'] : [] })}
          {activeTab === 'market_equipment' && renderQueue({ type: 'equipment', title: 'بررسی تجهیزات پزشکی', description: isOperational ? 'صف واقعی با فایل یک‌بارمصرف، کنترل اصالت و اقدام دلیل‌دار' : 'کنترل هویت فروشنده، دسته، ادعای سلامت، اصالت، سرویس و مالکیت', items: equipmentCases, availableActions: !isOperational || capabilities.canReviewMarketplace ? ['approve', 'changes', 'hide', 'reject'] : [] })}
          {activeTab === 'market_spaces' && renderQueue({ type: 'space', title: 'بررسی فضاهای درمانی', description: isOperational ? 'صف واقعی با حفظ موقعیت خصوصی، فایل کنترل‌شده و اقدام دلیل‌دار' : 'کنترل نوع فضا، اختیار واگذاری، کاربری ادعاشده و حریم خصوصی موقعیت', items: spaceCases, availableActions: !isOperational || capabilities.canReviewMarketplace ? ['approve', 'changes', 'hide', 'reject'] : [] })}
          {activeTab === 'organizations' && renderQueue({ type: 'organization', title: 'تأیید مراکز', description: 'تطبیق نوع مرکز، مالکیت، شعب و مجوز', items: organizations, availableActions: !isOperational || capabilities.canReviewOrganizations ? ['approve', 'changes', 'suspend', 'reject'] : [] })}
          {activeTab === 'credentials' && renderQueue({ type: 'credential', title: 'مدارک حرفه‌ای کارجو', description: isOperational ? 'صف واقعی با شماره مجوز ماسک‌شده، دریافت یک‌بارمصرف و ثبت هر دسترسی' : 'صف مستقل با دسترسی محدود ناظر مدارک', items: credentials, availableActions: !isOperational || capabilities.canReviewCredentials ? ['approve', 'changes', 'reject'] : [] })}
          {activeTab === 'reports' && renderQueue({ type: 'report', title: 'گزارش‌های تخلف', description: isOperational ? 'صف جداگانه آگهی و پیام با کمینه‌سازی داده، اقدام دلیل‌دار و سابقه حسابرسی' : 'رسیدگی با کمترین دسترسی لازم', items: reports, availableActions: !isOperational || capabilities.canResolveAbuseReports ? ['close', 'hide', 'suspend'] : [] })}
          {activeTab === 'entitlements' && <div className="dashboard-view">
            <div className="dashboard-page-head"><div><p>فریمیوم پایلوت</p><h1>اعطای دستی سهمیه</h1><small>هر اعطا یا لغو با عامل، دلیل و زمان ثبت می‌شود.</small></div><span className="admin-queue-count">{entitlements.filter((item) => !item.revokedAt).length.toLocaleString('fa-IR')} فعال</span></div>
            {!isOperational && <div className="admin-demo-warning"><span>!</span><p><strong>این بخش فقط در حساب عملیاتی مدیر فعال است.</strong> پیش‌نمایش دمو سهمیه پایدار نمی‌سازد.</p></div>}
            {isOperational && !capabilities.canGrantEntitlements && <div className="admin-demo-warning"><span>ق</span><p><strong>سطح دسترسی مدیر لازم است.</strong> ناظر نمی‌تواند سهمیه اعطا یا لغو کند.</p></div>}
            {isOperational && capabilities.canGrantEntitlements && <form className="admin-entitlement-form" onSubmit={grantEntitlement}>
              <label><span>مرکز</span><select value={entitlementDraft.organizationId} onChange={(event) => setEntitlementDraft((current) => ({ ...current, organizationId: event.target.value }))} required><option value="">انتخاب مرکز</option>{entitlementOrganizations.map((organization) => <option key={organization.id} value={organization.id}>{organization.publicName} · {organization.verificationStatus}</option>)}</select></label>
              <label><span>نوع سهمیه</span><select value={entitlementDraft.type} onChange={(event) => setEntitlementDraft((current) => ({ ...current, type: event.target.value as AdminEntitlementType }))}><option value="active_job_slot">جایگاه آگهی فعال</option><option value="job_extension">تمدید آگهی</option><option value="featured_job">آگهی ویژه</option></select></label>
              <label><span>تعداد</span><input type="number" min="1" max="100" value={entitlementDraft.quantity} onChange={(event) => setEntitlementDraft((current) => ({ ...current, quantity: Number(event.target.value) }))} /></label>
              <label><span>تاریخ پایان اختیاری</span><input type="date" value={entitlementDraft.endsAt} onChange={(event) => setEntitlementDraft((current) => ({ ...current, endsAt: event.target.value }))} /></label>
              <label className="admin-entitlement-reason"><span>دلیل اعطا</span><textarea value={entitlementDraft.reason} onChange={(event) => setEntitlementDraft((current) => ({ ...current, reason: event.target.value }))} minLength={8} maxLength={500} placeholder="دلیل روشن و قابل حسابرسی…" /></label>
              <button className="primary-button" type="submit" disabled={entitlementSubmitting}>{entitlementSubmitting ? 'در حال ثبت…' : 'ثبت سهمیه'}</button>
            </form>}
            <div className="admin-entitlement-list">{entitlements.length === 0 ? <div className="admin-empty-state">سهمیه اضافه‌ای ثبت نشده است.</div> : entitlements.map((entitlement) => <article key={entitlement.id} className={entitlement.revokedAt ? 'revoked' : ''}><div><strong>{entitlement.organizationName}</strong><small>{entitlement.type === 'active_job_slot' ? 'جایگاه آگهی فعال' : entitlement.type === 'job_extension' ? 'تمدید آگهی' : 'آگهی ویژه'} · {entitlement.quantity.toLocaleString('fa-IR')} عدد</small></div><div><time>{entitlement.endsAt ? `تا ${persianDate(entitlement.endsAt)}` : 'بدون پایان'}</time>{entitlement.revokedAt ? <span>لغوشده</span> : isOperational && capabilities.canGrantEntitlements ? <button type="button" onClick={() => void revokeEntitlement(entitlement)}>لغو با دلیل</button> : null}</div></article>)}</div>
          </div>}
          {activeTab === 'security' && <div className="dashboard-view admin-security-review">
            <div className="dashboard-page-head"><div><p>بسته شواهد پایلوت</p><h1>بازبینی امنیت را قابل پیگیری کنید</h1><small>کنترل‌های پیاده‌شده از تأیید انسانی و تنظیم ارائه‌دهنده‌ها جدا نگه داشته شده‌اند.</small></div><span className="admin-queue-count">{pilotReadiness ? `${pilotReadiness.blockingCount.toLocaleString('fa-IR')} مانع باز` : 'بدون امضای نهایی'}</span></div>
            <div className="admin-security-review-banner"><span aria-hidden="true"><UiIcon name="shield-check" size={23} /></span><div><strong>این صفحه تأیید امنیتی صادر نمی‌کند.</strong><p>شواهد خودکار آماده‌اند، اما ثبت تاریخ بازبینی فقط پس از بسته‌شدن موانع فنی و امضای موارد انسانی مجاز است.</p></div></div>
            <section className="dashboard-panel admin-recovery-objectives" aria-labelledby="recovery-objectives-title"><div className="dashboard-panel-head"><div><h2 id="recovery-objectives-title">هدف‌های بازیابی پایلوت</h2><p>هدف محصول تأیید شده است؛ تمرین عملی و نتیجه آن هنوز ثبت نشده‌اند.</p></div><span>تأیید محصول</span></div><div>{recoveryObjectives.map((objective) => <article key={objective.id}><strong>{objective.value}</strong><div><span>{objective.label}</span><small>{objective.detail}</small></div></article>)}</div></section>
            <div className="admin-security-review-columns">
              <section className="dashboard-panel"><div className="dashboard-panel-head"><div><h2>کنترل‌های دارای پوشش خودکار</h2><p>قواعدی که با آزمون تکرارپذیر محافظت می‌شوند.</p></div><span>پوشش‌شده</span></div><div className="admin-security-evidence-list">{automatedSecurityEvidence.map((item) => <article key={item.id}><span aria-hidden="true">✓</span><div><strong>{item.title}</strong><p>{item.detail}</p><small>{item.evidence}</small></div></article>)}</div></section>
              <section className="dashboard-panel"><div className="dashboard-panel-head"><div><h2>بازبینی انسانی ضروری</h2><p>این موارد با آزمون کد جایگزین نمی‌شوند.</p></div><span className="manual">باز</span></div><div className="admin-security-manual-list">{manualSecurityReviews.map((item, index) => <article key={item.id}><span>{(index + 1).toLocaleString('fa-IR')}</span><div><strong>{item.title}</strong><p>{item.detail}</p></div><b>نیازمند امضا</b></article>)}</div></section>
            </div>
            <section className="dashboard-panel admin-security-runtime"><div className="dashboard-panel-head"><div><h2>وضعیت زنده دروازه‌ها</h2><p>تنظیمات واقعی محیط؛ موارد موکول‌شده با مانع فنی یکسان نیستند.</p></div><span>{pilotReadiness?.readyForPilot ? 'آماده' : 'ناتمام'}</span></div>{pilotReadiness ? <div className="admin-security-runtime-grid">{pilotReadiness.gates.map((gate) => <article key={gate.id} className={gate.status}><span aria-hidden="true">{gate.status === 'ready' ? '✓' : gate.status === 'deferred' ? '↗' : '!'}</span><div><strong>{gate.label}</strong><p>{gate.detail}</p></div><b>{gate.status === 'ready' ? 'آماده' : gate.status === 'deferred' ? 'موکول‌شده' : 'مانع'}</b></article>)}</div> : <div className="admin-empty-state">{isOperational ? 'وضعیت زنده فقط برای مدیر سیستم قابل مشاهده است.' : 'در حساب عملیاتی مدیر، وضعیت واقعی ارائه‌دهنده‌ها و سیاست‌ها نمایش داده می‌شود.'}</div>}</section>
            <section className="dashboard-panel admin-security-retention-summary"><div><span aria-hidden="true"><UiIcon name="file-text" size={21} /></span><div><h2>شاهد نگهداری داده</h2><p>{retentionPreview ? `${retentionPreview.summary.protectedReferencedFiles.toLocaleString('fa-IR')} فایل متصل حفاظت شده و ${retentionPreview.summary.fileReviewCandidates.toLocaleString('fa-IR')} فایل فقط برای بازبینی علامت خورده است.` : 'گزارش جمعی نگهداری داده در نمای کلی مدیر قرار دارد.'}</p></div></div><b>حذف غیرفعال</b></section>
            <div className="admin-security-runbook-banner"><span aria-hidden="true"><UiIcon name="warning" size={22} /></span><div><strong>اجرای بازیابی از این صفحه ممکن نیست.</strong><p>این راهنما فقط ترتیب، مسئولیت و شاهد لازم را مشخص می‌کند. آزمون باید در محیط جدا انجام شود و بازیابی دیتابیس فعال نیازمند تأیید انسانی است.</p></div><b>راهنمای عملیاتی</b></div>
            <div className="admin-security-runbooks">
              <section className="dashboard-panel" aria-labelledby="recovery-runbook-title"><div className="dashboard-panel-head"><div><h2 id="recovery-runbook-title">راهنمای بازیابی داده</h2><p>ترتیب ایمن برای D1 و فایل‌های خصوصی R2.</p></div><span className="manual">اجرا نشده</span></div><ol className="admin-runbook-list">{recoveryRunbook.map((step, index) => <li key={step.id}><span>{(index + 1).toLocaleString('fa-IR')}</span><div><strong>{step.title}</strong><p>{step.detail}</p><small>شاهد لازم: {step.evidence}</small></div></li>)}</ol></section>
              <section className="dashboard-panel" aria-labelledby="incident-runbook-title"><div className="dashboard-panel-head"><div><h2 id="incident-runbook-title">پاسخ‌گویی به رخداد</h2><p>چرخه تشخیص، مهار، بازیابی و بهبود.</p></div><span className="manual">مسئول باز</span></div><ol className="admin-runbook-list incident">{incidentResponseRunbook.map((step, index) => <li key={step.id}><span>{(index + 1).toLocaleString('fa-IR')}</span><div><strong>{step.title}</strong><p>{step.detail}</p></div></li>)}</ol></section>
            </div>
            <section className="dashboard-panel admin-recovery-open"><div className="dashboard-panel-head"><div><h2>پیش‌نیازهای باز</h2><p>تا بسته‌شدن این موارد، تمرین بازیابی و تأیید نهایی انجام‌شده محسوب نمی‌شود.</p></div><span className="manual">۴ مورد باز</span></div><div>{recoveryOpenRequirements.map((item) => <p key={item}><span aria-hidden="true">!</span>{item}</p>)}</div></section>
            <section className="dashboard-panel admin-recovery-drill" aria-labelledby="recovery-drill-title"><div className="dashboard-panel-head"><div><h2 id="recovery-drill-title">برنامه تمرین بازیابی</h2><p>تمرین فقط با داده ساختگی، محیط جدا و تأییدکننده مستقل اجرا می‌شود.</p></div><span className="manual">اجرا نشده</span></div><ol>{recoveryDrillStages.map((stage, index) => <li key={stage.id}><span>{(index + 1).toLocaleString('fa-IR')}</span><div><strong>{stage.title}</strong><small>{stage.owner}</small><p>{stage.detail}</p></div></li>)}</ol><div className="admin-recovery-drill-rules"><div><h3>معیار قبولی</h3>{recoveryAcceptanceCriteria.map((item) => <p key={item}><span aria-hidden="true">✓</span>{item}</p>)}</div><div className="stop"><h3>شرایط توقف فوری</h3>{recoveryStopConditions.map((item) => <p key={item}><span aria-hidden="true">!</span>{item}</p>)}</div></div></section>
          </div>}
          {activeTab === 'recovery' && <div className="dashboard-view admin-recovery-workspace">
            <div className="dashboard-page-head"><div><p>آماده‌سازی تمرین بدون داده واقعی</p><h1>تمرین بازیابی را پیش از اجرا آماده کنید</h1><small>مسئولیت‌ها، محیط جدا، داده ساختگی و شواهد قبولی در یک صفحه.</small></div><span className="admin-queue-count">۳ از ۳ نقش مشخص</span></div>
            <div className="admin-recovery-status-banner"><span aria-hidden="true"><UiIcon name="shield-check" size={22} /></span><div><strong>دیتابیس تمرینی جدا با داده ساختگی آماده است.</strong><p>ساختار جاری و گردش نمونه کنترل شده‌اند؛ فعال‌سازی R2، ساخت نسخه دوم فایل و تفکیک دسترسی‌ها هنوز باقی است.</p></div><b>D1 آماده</b></div>
            <section className="dashboard-panel" aria-labelledby="recovery-role-title"><div className="dashboard-panel-head"><div><h2 id="recovery-role-title">نقش‌ها و تفکیک مسئولیت</h2><p>بازبین مستقل نباید همان فردِ مسئول فنی سامانه باشد.</p></div><span className="manual">نقش‌ها مشخص</span></div><div className="admin-recovery-role-grid">{recoveryDrillRoles.map((role) => <article key={role.id} className={role.status}><span aria-hidden="true"><UiIcon name={role.status === 'assigned' ? 'seal-check' : 'clock'} size={20} /></span><div><strong>{role.title}</strong><b>{role.assignee}</b><p>{role.detail}</p></div><small>{role.status === 'assigned' ? 'ثبت‌شده' : 'نیازمند تعیین'}</small></article>)}</div></section>
            <section className="dashboard-panel admin-recovery-setup" aria-labelledby="recovery-environment-title"><div className="dashboard-panel-head"><div><h2 id="recovery-environment-title">چک‌لیست محیط جدا</h2><p>وضعیت واقعی آماده‌سازی، بدون نمایش شناسه یا دسترسی عملیاتی.</p></div><span className="manual">۳ آماده · ۲ باز · ۱ متوقف</span></div><ol>{recoveryEnvironmentSetup.map((item, index) => <li key={item.id} className={item.status}><span>{(index + 1).toLocaleString('fa-IR')}</span><div><strong>{item.title}</strong><p>{item.detail}</p></div><b>{item.statusLabel}</b></li>)}</ol></section>
            <section className="dashboard-panel admin-recovery-fixtures" aria-labelledby="recovery-fixture-title"><div className="dashboard-panel-head"><div><h2 id="recovery-fixture-title">manifest داده ساختگی</h2><p>داده تمرین باید قابل بازتولید و فاقد اطلاعات شخصی باشد.</p></div><span>۴ مجموعه</span></div><div>{recoveryFixtureManifest.map((fixture) => <article key={fixture.id}><span>{fixture.kind}</span><div><strong>{fixture.title}</strong><p>{fixture.contents}</p><small>کنترل یکپارچگی: {fixture.integrity}</small></div></article>)}</div></section>
            <section className="dashboard-panel admin-recovery-evidence" aria-labelledby="recovery-evidence-title"><div className="dashboard-panel-head"><div><h2 id="recovery-evidence-title">بسته شواهد تمرین</h2><p>فقط پس از اجرای واقعی تکمیل می‌شود و اطلاعات شخصی نمی‌پذیرد.</p></div><span className="manual">اجرا نشده</span></div><div>{recoveryEvidencePacket.map((item) => <p key={item}><span aria-hidden="true">□</span>{item}</p>)}</div><aside><strong>مرز فعلی</strong><p>دیتابیس جدا، داده ساختگی و bookmark پایه آماده‌اند؛ R2، دسترسی‌های تفکیک‌شده، نسخه دوم فایل و نتیجه تمرین هنوز وجود ندارند.</p></aside></section>
          </div>}
          {activeTab === 'audit' && <div className="dashboard-view"><div className="dashboard-page-head"><div><p>غیرقابل حذف در محصول اصلی</p><h1>سابقه حسابرسی</h1><small>عامل، هدف، دلیل و زمان هر اقدام.</small></div></div><div className="admin-audit-list">{auditEntries.length === 0 && <div className="admin-empty-state">هنوز اقدام مدیریتی ثبت نشده است.</div>}{auditEntries.map((entry) => <article key={entry.id}><span>حس</span><div><div><strong>{entry.action}</strong><time>{entry.time}</time></div><h2>{entry.target}</h2><p>{entry.reason}</p><small>عامل: {isOperational ? 'شناسه کارکنان ثبت‌شده' : 'مدیر آزمایشی'}</small></div></article>)}</div></div>}
          {notice && <div className="employer-inline-notice" role="status"><span>{notice}</span><button type="button" onClick={() => setNotice('')}>×</button></div>}
        </section>
      </div>
      <div className="dashboard-mobile-nav admin-mobile-nav"><AdminNav activeTab={activeTab} onTabChange={onTabChange} items={primaryMobileNavItems} label="دسترسی سریع مدیریت" /><button className={!primaryMobileNavItems.some((item) => item.id === activeTab) ? 'active admin-more-button' : 'admin-more-button'} type="button" aria-expanded={mobileNavigationOpen} aria-controls="admin-mobile-navigation" onClick={() => setMobileNavigationOpen(true)}><span aria-hidden="true"><UiIcon name="menu" size={19} /></span>بیشتر</button></div>
      {mobileNavigationOpen && <div className="admin-mobile-menu-overlay" onMouseDown={(event) => { if (event.currentTarget === event.target) setMobileNavigationOpen(false); }}><section ref={mobileNavigationRef} className="admin-mobile-menu" id="admin-mobile-navigation" role="dialog" aria-modal="true" aria-labelledby="admin-mobile-menu-title" tabIndex={-1}><header><div><p>ناوبری مدیریت</p><h2 id="admin-mobile-menu-title">همه بخش‌های پنل</h2></div><button type="button" aria-label="بستن فهرست بخش‌های مدیریت" onClick={() => setMobileNavigationOpen(false)}><UiIcon name="close" size={21} /></button></header><AdminNav activeTab={activeTab} onTabChange={(tab) => { onTabChange(tab); setMobileNavigationOpen(false); }} label="همه بخش‌های مدیریت" /></section></div>}
      {pendingAction && <div className="admin-action-overlay" onMouseDown={(event) => { if (event.currentTarget === event.target) setPendingAction(null); }}><form ref={actionDialogRef} className="admin-action-dialog" role="dialog" aria-modal="true" aria-labelledby="admin-action-title" tabIndex={-1} onSubmit={confirmAction}><div className="auth-dialog-top"><div><span className="demo-chip admin-chip">{isOperational ? 'اقدام عملیاتی' : 'اقدام نمایشی'}</span><p>ثبت دلیل اجباری است</p></div><button className="auth-close" type="button" onClick={() => setPendingAction(null)} aria-label="بستن پنجره اقدام">×</button></div><h2 id="admin-action-title">{actions[pendingAction.action].label}</h2><p>پرونده: <strong>{pendingAction.item.title}</strong></p><label><span>دلیل اقدام</span><textarea autoFocus value={reason} onChange={(event) => setReason(event.target.value)} placeholder="دلیل روشن و قابل پیگیری بنویسید..." /></label>{error && <p className="auth-error" role="alert">{error}</p>}<div><button className="secondary-button" type="button" onClick={() => setPendingAction(null)}>انصراف</button><button className="primary-button" type="submit">{isOperational ? 'ثبت اقدام و سابقه' : 'ثبت اقدام نمایشی'}</button></div></form></div>}
    </main>
  );
}
