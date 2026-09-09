export type PublicHealthMarketKind = 'equipment' | 'spaces';

export type PublicHealthMarketListing = {
  id: string;
  kind: PublicHealthMarketKind;
  title: string;
  category: string;
  seller: string;
  city: string;
  district: string;
  condition: string;
  price: string;
  verified: boolean;
  fresh?: boolean;
  glyph: string;
  summary: string;
  facts: [string, string][];
  latitude?: number;
  longitude?: number;
};

export type PublicHealthMarketResponse = {
  source: 'persistent' | 'demo_fallback';
  listings: PublicHealthMarketListing[];
};

export const PUBLIC_HEALTH_MARKET_SEEDS: readonly PublicHealthMarketListing[] = [
  { id: 'ultrasound', kind: 'equipment', title: 'دستگاه سونوگرافی پرتابل', category: 'تصویربرداری', seller: 'شرکت تجهیز درمان آریا', city: 'تهران', district: 'ونک', condition: 'بازسازی‌شده', price: '۱ میلیارد و ۸۵۰ میلیون تومان', verified: true, fresh: true, glyph: 'US', summary: 'دستگاه پرتابل مناسب مطب و درمانگاه، سرویس‌شده و آماده بررسی حضوری توسط خریدار.', facts: [['برند و مدل', 'Mindray DP-50'], ['سال ساخت', '۲۰۲۱'], ['وضعیت سرویس', 'سرویس کامل تیر ۱۴۰۵'], ['گارانتی', '۶ ماه شرکت فروشنده']] },
  { id: 'monitor', kind: 'equipment', title: 'مانیتور علائم حیاتی پنج‌پارامتری', category: 'تجهیزات بیمارستانی', seller: 'مرکز جراحی سپید', city: 'کرج', district: 'جهانشهر', condition: 'کارکرده سالم', price: '۱۹۸ میلیون تومان', verified: true, glyph: 'ECG', summary: 'مناسب ریکاوری و اتاق عمل محدود؛ امکان بازدید و تست حضوری پیش از توافق.', facts: [['برند', 'Saadat'], ['تعداد موجود', '۲ دستگاه'], ['لوازم همراه', 'کابل و پروب کامل'], ['مدارک', 'فاکتور اولیه موجود']] },
  { id: 'dental-chair', kind: 'equipment', title: 'یونیت دندان‌پزشکی کامل', category: 'دندان‌پزشکی', seller: 'کلینیک لبخند', city: 'قزوین', district: 'خیام', condition: 'کارکرده', price: 'قیمت توافقی', verified: false, fresh: true, glyph: 'DEN', summary: 'یونیت فعال کلینیک با امکان بازدید؛ وضعیت فنی نهایی باید توسط خریدار بررسی شود.', facts: [['برند', 'وصال گستر'], ['سال نصب', '۱۳۹۹'], ['کمپرسور', 'همراه دستگاه'], ['وضعیت ادعا', 'هنوز بررسی نشده']] },
  { id: 'lab-analyzer', kind: 'equipment', title: 'سل کانتر سه‌پارامتره آزمایشگاهی', category: 'آزمایشگاه', seller: 'آزمایشگاه پارس', city: 'مشهد', district: 'سجاد', condition: 'بازسازی‌شده', price: '۷۹۰ میلیون تومان', verified: true, glyph: 'LAB', summary: 'دستگاه آماده راه‌اندازی با سابقه سرویس ثبت‌شده و امکان آموزش اولیه کاربر.', facts: [['مدل', 'Sysmex KX-21N'], ['ظرفیت', '۶۰ تست در ساعت'], ['سرویس', 'مستندات موجود'], ['آموزش', 'یک جلسه حضوری']] },
  { id: 'physio', kind: 'equipment', title: 'دستگاه الکتروتراپی کلینیکی', category: 'توان‌بخشی', seller: 'مرکز توان‌بخشی مهر', city: 'رشت', district: 'گلسار', condition: 'نو', price: '۲۳۵ میلیون تومان', verified: true, glyph: 'PT', summary: 'دستگاه چندکاناله مناسب کلینیک فیزیوتراپی با گارانتی رسمی تأمین‌کننده.', facts: [['کانال', 'چهار کانال مستقل'], ['گارانتی', '۱۲ ماه'], ['آموزش', 'راه‌اندازی رایگان'], ['ارسال', 'هماهنگی مستقیم طرفین']] },
  { id: 'clinic-room', kind: 'spaces', title: 'اتاق مجهز در کلینیک پزشکی', category: 'اتاق مطب', seller: 'کلینیک پزشکان نیلوفر', city: 'تهران', district: 'یوسف‌آباد', condition: 'اشتراک فضا', price: 'ماهانه ۲۸ میلیون تومان', verified: true, fresh: true, glyph: 'ROOM', summary: 'اتاق مستقل داخل کلینیک فعال، مناسب پزشک یا روان‌شناس؛ منشی و فضای انتظار مشترک.', facts: [['متراژ اتاق', '۱۸ متر'], ['طبقه', 'سوم با آسانسور'], ['پارکینگ', 'یک جایگاه توافقی'], ['کاربری ادعاشده', 'درمانی · بررسی‌شده']], latitude: 35.7297, longitude: 51.4073 },
  { id: 'dental-office', kind: 'spaces', title: 'مطب دندان‌پزشکی تجهیزشده', category: 'مطب', seller: 'مالک مستقیم', city: 'کرج', district: 'گوهردشت', condition: 'اجاره تجهیزشده', price: '۵۰۰ میلیون ودیعه · ۴۵ میلیون اجاره', verified: false, glyph: 'DENT', summary: 'مطب دو یونیت با فضای استریل و انتظار؛ ادعای کاربری و تجهیزات هنوز بررسی نشده است.', facts: [['متراژ', '۹۵ متر'], ['اتاق', 'سه اتاق'], ['آسانسور', 'دارد'], ['وضعیت بررسی', 'در انتظار بررسی']], latitude: 35.8466, longitude: 50.9364 },
  { id: 'lab-space', kind: 'spaces', title: 'فضای آماده آزمایشگاه تشخیص طبی', category: 'آزمایشگاه', seller: 'مجتمع پزشکی آفتاب', city: 'مشهد', district: 'احمدآباد', condition: 'رهن و اجاره', price: '۱ میلیارد ودیعه · توافقی', verified: true, fresh: true, glyph: 'LAB', summary: 'فضای تفکیک‌شده برای پذیرش، نمونه‌گیری و بخش فنی در مجتمع پزشکی پرتردد.', facts: [['متراژ', '۱۷۰ متر'], ['اتاق', 'پنج فضای تفکیک‌شده'], ['برق اضطراری', 'دارد'], ['کاربری', 'بررسی‌شده']], latitude: 36.2971, longitude: 59.5876 },
  { id: 'rehab-center', kind: 'spaces', title: 'فضای مرکز توان‌بخشی همکف', category: 'توان‌بخشی', seller: 'شرکت توسعه سلامت شمال', city: 'رشت', district: 'منظریه', condition: 'فروش', price: '۲۲ میلیارد تومان', verified: true, glyph: 'REHAB', summary: 'فضای همکف با ورودی بدون پله و سالن تمرین؛ مناسب فیزیوتراپی یا کاردرمانی.', facts: [['متراژ', '۲۴۰ متر'], ['دسترسی', 'ورودی ویلچر'], ['پارکینگ', 'سه جایگاه'], ['سند', 'قابل بررسی']], latitude: 37.2919, longitude: 49.6058 },
  { id: 'pharmacy-share', kind: 'spaces', title: 'واگذاری سهم فضای داروخانه فعال', category: 'داروخانه', seller: 'داروخانه مرکزی', city: 'قزوین', district: 'بلوار شمالی', condition: 'واگذاری سهم', price: 'شرایط توافقی', verified: false, glyph: 'PH', summary: 'پیشنهاد همکاری و واگذاری سهم؛ بررسی حقوقی و مجوزها بر عهده طرفین و نهادهای مربوط است.', facts: [['متراژ', '۱۱۰ متر'], ['نوع پیشنهاد', 'واگذاری سهم'], ['مجوز ادعایی', 'هنوز بررسی نشده'], ['قرارداد آنلاین', 'در محصول انجام نمی‌شود']], latitude: 36.2925, longitude: 50.0061 },
] as const;
