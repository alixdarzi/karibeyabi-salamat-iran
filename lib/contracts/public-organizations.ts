import type { PublicJob } from './public-jobs.js';

export type PublicOrganizationBranch = {
  id: string;
  name: string;
  city: string;
  district: string;
  primary: boolean;
};

export type PublicOrganizationProfile = {
  id: string;
  name: string;
  type: string;
  introduction: string;
  verified: boolean;
  branches: PublicOrganizationBranch[];
};

export type PublicOrganization = PublicOrganizationProfile & {
  activeJobs: PublicJob[];
};

export type PublicOrganizationsResponse = {
  source: 'persistent' | 'demo_fallback';
  organizations: PublicOrganization[];
};

export const PUBLIC_ORGANIZATION_PROFILE_SEEDS: readonly PublicOrganizationProfile[] = [
  { id: 'org-icu', name: 'بیمارستان سپیدار', type: 'بیمارستان خصوصی', introduction: 'مرکز درمانی چندتخصصی با تمرکز بر مراقبت ایمن، فرایندهای روشن و همکاری منظم میان اعضای تیم درمان.', verified: true, branches: [{ id: 'branch-icu-east', name: 'شعبه تهرانپارس', city: 'تهران', district: 'تهرانپارس', primary: true }, { id: 'branch-icu-north', name: 'کلینیک پاسداران', city: 'تهران', district: 'پاسداران', primary: false }] },
  { id: 'org-lab', name: 'آزمایشگاه آریا', type: 'آزمایشگاه تشخیص پزشکی', introduction: 'آزمایشگاه تشخیص پزشکی با محیط حرفه‌ای، کنترل کیفیت داخلی و فرایند مشخص تحویل شیفت.', verified: true, branches: [{ id: 'branch-lab-main', name: 'شعبه مرکزی', city: 'تهران', district: 'ونک', primary: true }] },
  { id: 'org-physio', name: 'مرکز توان‌بخشی مهر', type: 'مرکز توان‌بخشی', introduction: 'مرکز توان‌بخشی متمرکز بر خدمات فیزیوتراپی ارتوپدی و نورولوژی با برنامه درمان ثبت‌شده و تیم چندرشته‌ای.', verified: true, branches: [{ id: 'branch-physio-main', name: 'مرکز سجاد', city: 'مشهد', district: 'سجاد', primary: true }] },
  { id: 'org-gp', name: 'درمانگاه شبانه‌روزی نور', type: 'درمانگاه شبانه‌روزی', introduction: 'درمانگاه عمومی شبانه‌روزی با خدمات سرپایی و برنامه توسعه تیم شیفت؛ اطلاعات مرکز در حال بررسی است.', verified: false, branches: [{ id: 'branch-gp-main', name: 'شعبه گلسار', city: 'رشت', district: 'گلسار', primary: true }] },
  { id: 'org-pharmacy', name: 'داروخانه شبانه‌روزی رازی', type: 'داروخانه شبانه‌روزی', introduction: 'داروخانه شبانه‌روزی با تیم نسخه‌پیچی باتجربه و گردش کاری مشخص برای شیفت‌های روز و شب.', verified: true, branches: [{ id: 'branch-pharmacy-main', name: 'شعبه جهانشهر', city: 'کرج', district: 'جهانشهر', primary: true }] },
  { id: 'org-dental', name: 'کلینیک دندان‌پزشکی لبخند', type: 'کلینیک دندان‌پزشکی', introduction: 'کلینیک چندیونیتی با همکاری دندان‌پزشکان عمومی و متخصص و امکان برنامه‌ریزی منعطف روزهای حضور.', verified: true, branches: [{ id: 'branch-dental-main', name: 'شعبه خیام', city: 'قزوین', district: 'خیام', primary: true }] },
] as const;
