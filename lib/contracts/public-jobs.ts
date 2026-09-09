export type PublicJob = {
  id: string;
  organizationId: string;
  title: string;
  employer: string;
  city: string;
  district: string;
  schedule: string;
  salary: string;
  category: string;
  verified: boolean;
  fresh?: boolean;
  showApproximateLocation: boolean;
  latitude?: number;
  longitude?: number;
  availableFrom: string;
  description: string;
  requirements: string[];
};

export type PublicJobsResponse = {
  source: 'persistent' | 'demo_fallback';
  jobs: PublicJob[];
};

export const PUBLIC_JOB_SEEDS: readonly PublicJob[] = [
  { id: 'icu', organizationId: 'org-icu', title: 'پرستار بخش ICU', employer: 'بیمارستان سپیدار', city: 'تهران', district: 'تهرانپارس', schedule: 'شیفت چرخشی', salary: '۲۸ تا ۳۴ میلیون تومان', category: 'پرستار', verified: true, fresh: true, showApproximateLocation: true, latitude: 35.731, longitude: 51.531, availableFrom: 'در اولین فرصت', description: 'همکاری در بخش مراقبت‌های ویژه با تیم درمان منظم، شرح وظایف روشن و امکان پیگیری مرحله‌به‌مرحله درخواست.', requirements: ['مدرک پرستاری', 'پایان طرح یا معافیت', 'حداقل یک سال سابقه'] },
  { id: 'lab', organizationId: 'org-lab', title: 'کارشناس علوم آزمایشگاهی', employer: 'آزمایشگاه آریا', city: 'تهران', district: 'ونک', schedule: 'شیفت صبح', salary: 'حقوق توافقی', category: 'آزمایشگاه', verified: true, showApproximateLocation: true, latitude: 35.757, longitude: 51.409, availableFrom: 'حداکثر دو هفته', description: 'همکاری در بخش فنی و نمونه‌گیری آزمایشگاه با فرایند مشخص تحویل شیفت و کنترل کیفیت داخلی.', requirements: ['مدرک علوم آزمایشگاهی', 'پایان طرح یا معافیت', 'دقت در ثبت و کنترل نمونه'] },
  { id: 'physio', organizationId: 'org-physio', title: 'فیزیوتراپیست', employer: 'مرکز توان‌بخشی مهر', city: 'مشهد', district: 'سجاد', schedule: 'پاره‌وقت', salary: 'درصدی · تسویه هفتگی', category: 'پیراپزشکی', verified: true, fresh: true, showApproximateLocation: true, latitude: 36.316, longitude: 59.548, availableFrom: 'از ابتدای ماه آینده', description: 'همکاری پاره‌وقت با مراجعان ارتوپدی و نورولوژی در مرکز توان‌بخشی مجهز و برنامه کاری قابل‌توافق.', requirements: ['مدرک فیزیوتراپی', 'شماره نظام پزشکی معتبر', 'توانایی ثبت برنامه درمان'] },
  { id: 'gp', organizationId: 'org-gp', title: 'پزشک عمومی مسئول فنی', employer: 'درمانگاه شبانه‌روزی نور', city: 'رشت', district: 'گلسار', schedule: 'عصر و شب', salary: '۳۵ تا ۴۵ میلیون تومان', category: 'پزشک', verified: false, showApproximateLocation: false, availableFrom: 'پس از تکمیل بررسی مرکز', description: 'مسئولیت فنی شیفت عصر و شب درمانگاه؛ مشخصات مرکز هنوز در صف بررسی قرار دارد.', requirements: ['مدرک پزشکی عمومی', 'شماره نظام پزشکی معتبر', 'امکان پذیرش مسئولیت فنی'] },
  { id: 'pharmacy', organizationId: 'org-pharmacy', title: 'داروساز مسئول فنی', employer: 'داروخانه شبانه‌روزی رازی', city: 'کرج', district: 'جهانشهر', schedule: 'تمام‌وقت', salary: 'توافقی', category: 'داروساز', verified: true, showApproximateLocation: true, latitude: 35.835, longitude: 50.963, availableFrom: 'در اولین فرصت', description: 'همکاری تمام‌وقت در داروخانه شبانه‌روزی با تیم نسخه‌پیچی باتجربه و برنامه شیفت روشن.', requirements: ['مدرک داروسازی', 'مجوز مسئول فنی', 'آشنایی با سامانه‌های بیمه'] },
  { id: 'dental', organizationId: 'org-dental', title: 'دندان‌پزشک عمومی', employer: 'کلینیک دندان‌پزشکی لبخند', city: 'قزوین', district: 'خیام', schedule: 'روزهای شناور', salary: '۵۰ درصد · تسویه روزانه', category: 'دندانپزشک', verified: true, showApproximateLocation: false, availableFrom: 'زمان توافقی', description: 'همکاری در کلینیک چندیونیتی با امکان انتخاب روزهای حضور و تسویه روزانه بر اساس خدمات انجام‌شده.', requirements: ['مدرک دندان‌پزشکی', 'شماره نظام پزشکی معتبر', 'حداقل یک سال تجربه بالینی'] },
] as const;
