'use client';

import { FormEvent, useMemo, useState } from 'react';
import RealMap from './real-map';
import { IranJurisdictionSelect, IranLocationFields } from './iran-location-fields';
import type { EmployerJobQuestionInput } from '../lib/contracts/employer-workspace';
import { getIranCityCenter, hasKnownIranCityCenter } from '../lib/reference/iran-locations';

export type JobWizardMode = 'draft' | 'review';

type WizardData = {
  primaryOccupation: string;
  alternativeOccupations: string[];
  specialty: string;
  serviceLine: string;
  professionalRole: string;
  title: string;
  openings: number;
  branch: string;
  city: string;
  district: string;
  privateAddress: string;
  workplaceType: string;
  employmentType: string;
  shift: string;
  detailedSchedule: boolean;
  weekdays: string[];
  startTime: string;
  endTime: string;
  showApproximateLocation: boolean;
  publicLatitude: number;
  publicLongitude: number;
  degree: string;
  experience: string;
  planStatus: string;
  requiresLocationLicense: boolean;
  licenseArea: string;
  skills: string;
  responsibilities: string;
  specialConditionsEnabled: boolean;
  genderPreference: string;
  agePreference: string;
  specialConditionsReason: string;
  compensationBasis: string;
  minimumCompensation: string;
  maximumCompensation: string;
  percentage: string;
  settlementPeriod: string;
  benefits: string[];
  resumeRequired: boolean;
  credentialRequired: boolean;
  questions: string[];
};

export type JobWizardSubmission = Omit<WizardData, 'branch' | 'questions'> & {
  branchId: string;
  branch: string;
  compensationLabel: string;
  questions: EmployerJobQuestionInput[];
};

export interface JobWizardBranchOption {
  id: string;
  publicName: string;
  cityName: string;
}

interface JobWizardProps {
  defaultCity: string;
  branches?: JobWizardBranchOption[];
  organizationName?: string;
  persistenceMode?: 'demo' | 'operational';
  onCancel: () => void;
  onFinish: (submission: JobWizardSubmission, mode: JobWizardMode) => void;
}

const occupationOptions = ['پرستار', 'پزشک عمومی', 'ماما', 'بهیار', 'کارشناس علوم آزمایشگاهی', 'کارشناس بیهوشی', 'کارشناس اتاق عمل', 'فیزیوتراپیست', 'داروساز', 'دندان‌پزشک عمومی'];
const specialtyByOccupation: Record<string, string[]> = {
  'پرستار': ['عمومی', 'مراقبت‌های ویژه ICU', 'اورژانس', 'دیالیز', 'اتاق عمل'],
  'پزشک عمومی': ['عمومی', 'اورژانس', 'طب کار', 'پزشک خانواده'],
  'ماما': ['مامایی عمومی', 'زایشگاه', 'مراقبت بارداری'],
  'کارشناس علوم آزمایشگاهی': ['عمومی', 'نمونه‌گیری', 'هماتولوژی', 'میکروب‌شناسی'],
  'فیزیوتراپیست': ['عمومی', 'ارتوپدی', 'نورولوژی', 'ورزشی'],
  'داروساز': ['مسئول فنی', 'داروخانه بیمارستانی', 'داروخانه شهری'],
  'دندان‌پزشک عمومی': ['عمومی', 'ترمیمی و زیبایی', 'کودکان'],
};
const weekdayOptions = ['شنبه', 'یکشنبه', 'دوشنبه', 'سه‌شنبه', 'چهارشنبه', 'پنجشنبه', 'جمعه'];
const benefitOptions = ['بیمه', 'پاداش', 'غذا', 'اسکان', 'رفت‌وآمد', 'آموزش ضمن کار'];
const steps = [
  { number: 1, label: 'نیروی موردنیاز', short: 'حرفه' },
  { number: 2, label: 'محل و زمان', short: 'محل' },
  { number: 3, label: 'شرایط و شرح کار', short: 'شرایط' },
  { number: 4, label: 'حقوق و انتشار', short: 'انتشار' },
];

function initialData(defaultCity: string, defaultBranch: string): WizardData {
  const city = defaultCity || 'تهران';
  const [publicLatitude, publicLongitude] = getIranCityCenter(city);
  return {
    primaryOccupation: '', alternativeOccupations: [], specialty: '', serviceLine: '', professionalRole: 'نیروی اجرایی', title: '', openings: 1,
    branch: defaultBranch || 'شعبه مرکزی', city, district: '', privateAddress: '', workplaceType: 'درمانگاه', employmentType: 'تمام‌وقت', shift: 'صبح', detailedSchedule: false, weekdays: [], startTime: '08:00', endTime: '16:00', showApproximateLocation: false, publicLatitude, publicLongitude,
    degree: '', experience: 'بدون نیاز به سابقه', planStatus: 'پایان طرح یا معافیت', requiresLocationLicense: false, licenseArea: '', skills: '', responsibilities: '', specialConditionsEnabled: false, genderPreference: 'بدون ترجیح', agePreference: '', specialConditionsReason: '',
    compensationBasis: 'توافقی', minimumCompensation: '', maximumCompensation: '', percentage: '', settlementPeriod: 'ماهانه', benefits: [], resumeRequired: true, credentialRequired: false, questions: [],
  };
}

function compensationLabel(data: WizardData) {
  if (data.compensationBasis === 'بازه حقوق') return data.minimumCompensation && data.maximumCompensation ? `${data.minimumCompensation} تا ${data.maximumCompensation} میلیون تومان` : 'بازه حقوق';
  if (data.compensationBasis === 'مبلغ ثابت') return data.minimumCompensation ? `${data.minimumCompensation} میلیون تومان` : 'مبلغ ثابت';
  if (data.compensationBasis === 'درصدی') return data.percentage ? `${data.percentage} درصد · تسویه ${data.settlementPeriod}` : 'همکاری درصدی';
  if (data.compensationBasis === 'ساعتی' || data.compensationBasis === 'هر شیفت') return data.minimumCompensation ? `${data.minimumCompensation} میلیون تومان · ${data.compensationBasis}` : data.compensationBasis;
  return 'حقوق توافقی';
}

export default function JobWizard({ defaultCity, branches = [], organizationName = 'درمانگاه سپیدار', persistenceMode = 'demo', onCancel, onFinish }: JobWizardProps) {
  const [step, setStep] = useState(1);
  const [furthestStep, setFurthestStep] = useState(1);
  const [data, setData] = useState<WizardData>(() => initialData(defaultCity, branches[0]?.id ?? 'شعبه مرکزی'));
  const [questionDraft, setQuestionDraft] = useState('');
  const [error, setError] = useState('');
  const [savedAt, setSavedAt] = useState('همین حالا');

  const specialties = specialtyByOccupation[data.primaryOccupation] ?? ['عمومی'];
  const progress = `${(step / steps.length) * 100}%`;
  const previewTitle = data.title.trim() || (data.primaryOccupation ? `استخدام ${data.primaryOccupation}${data.specialty && data.specialty !== 'عمومی' ? ` ${data.specialty}` : ''} در ${data.city}` : 'عنوان فرصت شغلی');
  const selectedBranch = branches.find((branch) => branch.id === data.branch);
  const mapStartsAtSelectedCity = hasKnownIranCityCenter(data.city);
  const mapPreviewPoint = useMemo(() => [{ id: 'public-location', label: `${data.city}، حوالی ${data.district || 'محدوده انتخابی'}`, latitude: data.publicLatitude, longitude: data.publicLongitude, radius: 950 }], [data.city, data.district, data.publicLatitude, data.publicLongitude]);
  const completion = useMemo(() => {
    const checks = [data.primaryOccupation, data.title, data.city, data.employmentType, data.degree, data.responsibilities, data.compensationBasis];
    return Math.round((checks.filter(Boolean).length / checks.length) * 100);
  }, [data]);

  function update<K extends keyof WizardData>(key: K, value: WizardData[K]) {
    setData((current) => ({ ...current, [key]: value }));
    setSavedAt('چند ثانیه پیش');
    setError('');
  }

  function suggestedTitle() {
    if (!data.primaryOccupation) return;
    const role = data.professionalRole === 'نیروی اجرایی' ? '' : `${data.professionalRole} `;
    const detail = data.serviceLine || (data.specialty !== 'عمومی' ? data.specialty : '');
    update('title', `استخدام ${role}${data.primaryOccupation}${detail ? ` ${detail}` : ''} در ${data.city}`.replace(/\s+/g, ' ').trim());
  }

  function updateCity(city: string) {
    const [publicLatitude, publicLongitude] = getIranCityCenter(city);
    setData((current) => ({ ...current, city, publicLatitude, publicLongitude }));
    setSavedAt('چند ثانیه پیش');
    setError('');
  }

  function updatePublicLocation(publicLatitude: number, publicLongitude: number) {
    setData((current) => ({ ...current, publicLatitude, publicLongitude }));
    setSavedAt('چند ثانیه پیش');
  }

  function toggleAlternative(occupation: string) {
    if (data.alternativeOccupations.includes(occupation)) {
      update('alternativeOccupations', data.alternativeOccupations.filter((item) => item !== occupation));
      return;
    }
    if (data.alternativeOccupations.length >= 4) {
      setError('حداکثر چهار حرفه جایگزین می‌توانید انتخاب کنید.');
      return;
    }
    update('alternativeOccupations', [...data.alternativeOccupations, occupation]);
  }

  function toggleListItem(key: 'weekdays' | 'benefits', value: string) {
    const current = data[key];
    update(key, current.includes(value) ? current.filter((item) => item !== value) : [...current, value]);
  }

  function validate(currentStep: number) {
    if (currentStep === 1 && (!data.primaryOccupation || !data.title.trim())) return 'حرفه اصلی و عنوان آگهی را کامل کنید.';
    if (currentStep === 2 && (!data.branch || !data.city || !data.employmentType || !data.shift)) return 'شعبه، شهر، نوع همکاری و شیفت را کامل کنید.';
    if (currentStep === 2 && data.showApproximateLocation && !data.district.trim()) return 'برای نمایش نقشه، محله یا محدوده عمومی را وارد کنید.';
    if (currentStep === 2 && data.detailedSchedule && data.shift === 'سفارشی' && (!data.weekdays.length || !data.startTime || !data.endTime)) return 'برای برنامه سفارشی، حداقل یک روز و بازه ساعت لازم است.';
    if (currentStep === 3 && (!data.degree || !data.responsibilities.trim())) return 'حداقل مدرک و شرح وظایف را کامل کنید.';
    if (currentStep === 3 && data.requiresLocationLicense && !data.licenseArea) return 'شهر یا استان مجوز را انتخاب کنید.';
    if (currentStep === 3 && data.specialConditionsEnabled && (data.genderPreference !== 'بدون ترجیح' || data.agePreference) && !data.specialConditionsReason.trim()) return 'دلیل استفاده از شرایط فردی را برای سابقه مدیریتی بنویسید.';
    if (currentStep === 4 && data.compensationBasis === 'بازه حقوق' && (!data.minimumCompensation || !data.maximumCompensation)) return 'حداقل و حداکثر بازه حقوق را وارد کنید.';
    if (currentStep === 4 && data.compensationBasis === 'درصدی' && (!data.percentage || Number(data.percentage) <= 0 || Number(data.percentage) > 100)) return 'درصد همکاری باید عددی بین ۱ تا ۱۰۰ باشد.';
    return '';
  }

  function goNext() {
    const message = validate(step);
    if (message) { setError(message); return; }
    const next = Math.min(4, step + 1);
    setStep(next);
    setFurthestStep((current) => Math.max(current, next));
    setError('');
  }

  function finish(mode: JobWizardMode) {
    if (mode === 'review') {
      for (let current = 1; current <= 4; current += 1) {
        const message = validate(current);
        if (message) { setStep(current); setError(message); return; }
      }
    }
    const { branch, questions, ...rest } = data;
    onFinish({
      ...rest,
      title: previewTitle,
      primaryOccupation: data.primaryOccupation || 'حرفه تکمیل‌نشده',
      branchId: selectedBranch?.id ?? branch,
      branch: selectedBranch?.publicName ?? branch,
      district: data.district.trim(),
      compensationLabel: compensationLabel(data),
      questions: questions.map((prompt) => ({ prompt, type: 'short_text', required: false })),
    }, mode);
  }

  function addQuestion(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const value = questionDraft.trim();
    if (!value) return;
    if (data.questions.length >= 10) { setError('حداکثر ۱۰ پرسش سفارشی مجاز است.'); return; }
    update('questions', [...data.questions, value]);
    setQuestionDraft('');
  }

  return (
    <section className="job-wizard" aria-labelledby="job-wizard-title">
      <header className="job-wizard-header">
        <div><p>فرم اصلی ثبت فرصت</p><h2 id="job-wizard-title">آگهی را در چهار قدم روشن بسازید</h2></div>
        <div className="wizard-save-state"><span>✓</span><p><strong>{persistenceMode === 'operational' ? 'آماده ذخیره امن' : 'ذخیره خودکار نمایشی'}</strong><small>{persistenceMode === 'operational' ? `${savedAt} · ثبت نهایی در پایان فرم` : `${savedAt} · با تازه‌سازی پاک می‌شود`}</small></p></div>
      </header>

      <div className="wizard-progress-track" aria-hidden="true"><span style={{ width: progress }} /></div>
      <nav className="wizard-steps" aria-label="مراحل ثبت آگهی">
        {steps.map((item) => <button key={item.number} type="button" className={step === item.number ? 'active' : item.number < step ? 'done' : ''} disabled={item.number > furthestStep} onClick={() => { setStep(item.number); setError(''); }} aria-current={step === item.number ? 'step' : undefined}><span>{item.number < step ? '✓' : item.number.toLocaleString('fa-IR')}</span><div><strong>{item.label}</strong><small>{item.short}</small></div></button>)}
      </nav>

      <div className="wizard-body">
        <div className="wizard-form-panel">
          {step === 1 && <div className="wizard-step-panel" aria-labelledby="wizard-step-one">
            <div className="wizard-step-heading"><span>۱</span><div><h3 id="wizard-step-one">چه نیرویی می‌خواهید؟</h3><p>حرفه را انتخاب کنید؛ عنوان پیشنهادی را بعداً می‌توانید ویرایش کنید.</p></div></div>
            <div className="wizard-field-grid two">
              <label><span>حرفه اصلی <b>اجباری</b></span><select value={data.primaryOccupation} onChange={(event) => { update('primaryOccupation', event.target.value); update('specialty', ''); }}><option value="">انتخاب حرفه</option>{occupationOptions.map((item) => <option key={item}>{item}</option>)}</select><small>عنوان حرفه‌ای فرد موردنیاز؛ مثل پرستار یا فیزیوتراپیست</small></label>
              <label><span>تخصص یا بخش</span><select value={data.specialty} onChange={(event) => update('specialty', event.target.value)} disabled={!data.primaryOccupation}><option value="">انتخاب تخصص</option>{specialties.map((item) => <option key={item}>{item}</option>)}</select></label>
              <label><span>زمینه خدمت</span><select value={data.serviceLine} onChange={(event) => update('serviceLine', event.target.value)}><option value="">بدون زمینه خاص</option><option>اورژانس</option><option>دیالیز</option><option>زیبایی</option><option>انکولوژی</option><option>درمان سوءمصرف مواد MMT</option></select></label>
              <label><span>جایگاه حرفه‌ای</span><select value={data.professionalRole} onChange={(event) => update('professionalRole', event.target.value)}><option>نیروی اجرایی</option><option>مسئول فنی</option><option>مؤسس</option><option>سرپرست</option><option>نیروی جایگزین</option></select></label>
            </div>
            <fieldset className="wizard-choice-fieldset"><legend>حرفه‌های جایگزین قابل‌قبول <small>اختیاری · حداکثر ۴ مورد</small></legend><div className="wizard-choice-chips">{occupationOptions.filter((item) => item !== data.primaryOccupation).map((item) => <button type="button" key={item} className={data.alternativeOccupations.includes(item) ? 'selected' : ''} onClick={() => toggleAlternative(item)}>{data.alternativeOccupations.includes(item) ? '✓ ' : '+ '}{item}</button>)}</div></fieldset>
            <div className="wizard-title-row"><label><span>عنوان آگهی <b>اجباری</b></span><input value={data.title} onChange={(event) => update('title', event.target.value)} placeholder="مثلاً استخدام پرستار بخش ICU در تهران" /></label><button type="button" onClick={suggestedTitle} disabled={!data.primaryOccupation}>ساخت عنوان پیشنهادی</button><label className="openings-field"><span>ظرفیت</span><input type="number" min="1" max="99" value={data.openings} onChange={(event) => update('openings', Math.max(1, Number(event.target.value) || 1))} /></label></div>
          </div>}

          {step === 2 && <div className="wizard-step-panel" aria-labelledby="wizard-step-two">
            <div className="wizard-step-heading"><span>۲</span><div><h3 id="wizard-step-two">کجا و چه زمانی؟</h3><p>محل دقیق خصوصی می‌ماند؛ کارفرما فقط در صورت نیاز محدوده عمومی را فعال می‌کند.</p></div></div>
            <div className="wizard-field-grid three">
              <label><span>شعبه</span><select value={data.branch} onChange={(event) => { const value = event.target.value; update('branch', value); const selected = branches.find((branch) => branch.id === value); if (selected) updateCity(selected.cityName); }}>{branches.length ? branches.map((branch) => <option value={branch.id} key={branch.id}>{branch.publicName}</option>) : <><option>شعبه مرکزی</option><option>شعبه ونک</option><option>افزودن شعبه بعداً</option></>}</select></label>
              <IranLocationFields city={data.city} onCityChange={updateCity} required helperText="فهرست کشوری؛ محله و نشانی در فیلدهای جدا ثبت می‌شوند." />
              <label><span>نوع مرکز</span><select value={data.workplaceType} onChange={(event) => update('workplaceType', event.target.value)}><option>بیمارستان</option><option>درمانگاه</option><option>مطب</option><option>داروخانه</option><option>آزمایشگاه</option><option>مرکز توان‌بخشی</option><option>مرکز MMT</option></select></label>
              <label><span>نوع همکاری</span><select value={data.employmentType} onChange={(event) => update('employmentType', event.target.value)}><option>تمام‌وقت</option><option>پاره‌وقت</option><option>ساعتی</option><option>شیفتی</option><option>موقت</option><option>جایگزین</option></select></label>
              <label><span>الگوی شیفت</span><select value={data.shift} onChange={(event) => update('shift', event.target.value)}><option>صبح</option><option>عصر</option><option>شب</option><option>چرخشی</option><option>آنکال</option><option>شناور یا توافقی</option><option>سفارشی</option></select></label>
              <label><span>محله</span><input value={data.district} onChange={(event) => update('district', event.target.value)} placeholder="مثلاً تهرانپارس" /></label>
            </div>
            <label className="private-address-field"><span>نشانی دقیق شعبه <b>خصوصی</b></span><textarea value={data.privateAddress} onChange={(event) => update('privateAddress', event.target.value)} placeholder="نشانی کامل برای هماهنگی داخلی؛ در صفحه عمومی نشان داده نمی‌شود" /></label>
            <div className={`quick-location-option wizard-location-option ${data.showApproximateLocation ? 'enabled' : ''}`}>
              <label className="location-toggle"><input type="checkbox" checked={data.showApproximateLocation} onChange={(event) => update('showApproximateLocation', event.target.checked)} /><span className="toggle-track" aria-hidden="true"><i /></span><span><strong>نمایش محدوده تقریبی محل کار</strong><small>فقط یک دایره عمومی در حوالی محله نشان داده می‌شود؛ نشانی دقیق منتشر نمی‌شود.</small></span></label>
              {data.showApproximateLocation && <div className="quick-location-setup"><div className="wizard-location-copy"><strong>{data.city}، حوالی {data.district || 'محله انتخابی'}</strong><small>{mapStartsAtSelectedCity ? 'مرکز تقریبی عمومی از مختصات خصوصی جدا ذخیره می‌شود. برای جابه‌جایی دایره روی نقشه بزنید.' : 'برای این شهر پین اولیه در نمای ایران باز می‌شود؛ محدوده درست را روی نقشه انتخاب کنید.'}</small></div><RealMap points={mapPreviewPoint} selectedId="public-location" compact onLocationChange={updatePublicLocation} ariaLabel="انتخاب محدوده تقریبی عمومی محل کار روی نقشه واقعی" className="quick-location-preview" /></div>}
            </div>
            <label className="inline-check-row"><input type="checkbox" checked={data.detailedSchedule} onChange={(event) => update('detailedSchedule', event.target.checked)} /><span><strong>برنامه دقیق روز و ساعت</strong><small>برای شیفت شناور اختیاری است.</small></span></label>
            {data.detailedSchedule && <div className="schedule-builder"><div className="weekday-chips">{weekdayOptions.map((item) => <button type="button" className={data.weekdays.includes(item) ? 'selected' : ''} onClick={() => toggleListItem('weekdays', item)} key={item}>{item}</button>)}</div><label><span>از ساعت</span><input type="time" value={data.startTime} onChange={(event) => update('startTime', event.target.value)} /></label><label><span>تا ساعت</span><input type="time" value={data.endTime} onChange={(event) => update('endTime', event.target.value)} /></label></div>}
          </div>}

          {step === 3 && <div className="wizard-step-panel" aria-labelledby="wizard-step-three">
            <div className="wizard-step-heading"><span>۳</span><div><h3 id="wizard-step-three">شرایط و شرح کار</h3><p>شرایط حرفه‌ای را روشن بنویسید تا درخواست‌های نامرتبط کمتر شوند.</p></div></div>
            <div className="wizard-field-grid three">
              <label><span>حداقل مدرک <b>اجباری</b></span><select value={data.degree} onChange={(event) => update('degree', event.target.value)}><option value="">انتخاب مدرک</option><option>کاردانی مرتبط</option><option>کارشناسی مرتبط</option><option>کارشناسی ارشد مرتبط</option><option>دکترای حرفه‌ای</option><option>بورد تخصصی</option></select></label>
              <label><span>حداقل سابقه</span><select value={data.experience} onChange={(event) => update('experience', event.target.value)}><option>بدون نیاز به سابقه</option><option>حداقل ۱ سال</option><option>حداقل ۲ سال</option><option>حداقل ۳ سال</option><option>حداقل ۵ سال</option></select></label>
              <label><span>وضعیت طرح</span><select value={data.planStatus} onChange={(event) => update('planStatus', event.target.value)}><option>پایان طرح یا معافیت</option><option>امکان گذراندن طرح</option><option>طرح مهم نیست</option></select></label>
            </div>
            <div className="license-panel"><label className="inline-check-row"><input type="checkbox" checked={data.requiresLocationLicense} onChange={(event) => update('requiresLocationLicense', event.target.checked)} /><span><strong>مجوز معتبر برای شهر یا استان محل کار لازم است</strong><small>مثل پروانه مسئول فنی یا پروانه مطب وابسته به محل.</small></span></label>{data.requiresLocationLicense && <label><span>محدوده اعتبار مجوز</span><IranJurisdictionSelect value={data.licenseArea} onChange={(value) => update('licenseArea', value)} /></label>}</div>
            <label className="wide-text-field"><span>مهارت‌ها و دستگاه‌ها</span><input value={data.skills} onChange={(event) => update('skills', event.target.value)} placeholder="مثلاً ونتیلاتور، نمونه‌گیری، تزریقات؛ با ویرگول جدا کنید" /></label>
            <label className="wide-text-field"><span>شرح وظایف <b>اجباری</b></span><textarea value={data.responsibilities} onChange={(event) => update('responsibilities', event.target.value)} placeholder="کارهای اصلی، ترکیب تیم، مسئولیت هر شیفت و انتظارات مرکز را کوتاه و روشن بنویسید." /></label>
            <details className="special-conditions" open={data.specialConditionsEnabled} onToggle={(event) => update('specialConditionsEnabled', event.currentTarget.open)}><summary><span><strong>شرایط خاص فردی</strong><small>اختیاری؛ ممکن است اعتماد و دامنه متقاضیان را کاهش دهد.</small></span><b>{data.specialConditionsEnabled ? 'بستن' : 'بازکردن'}</b></summary><div className="special-conditions-body"><div className="bias-warning">این شروط باید دلیل شغلی روشن داشته باشند و برای سابقه مدیریتی ثبت می‌شوند.</div><div className="wizard-field-grid two"><label><span>ترجیح جنسیت</span><select value={data.genderPreference} onChange={(event) => update('genderPreference', event.target.value)}><option>بدون ترجیح</option><option>خانم</option><option>آقا</option></select></label><label><span>بازه سن</span><input value={data.agePreference} onChange={(event) => update('agePreference', event.target.value)} placeholder="مثلاً ۲۵ تا ۴۰ سال" /></label></div><label className="wide-text-field"><span>دلیل استفاده از شرط</span><textarea value={data.specialConditionsReason} onChange={(event) => update('specialConditionsReason', event.target.value)} placeholder="دلیل عملیاتی و مرتبط با شغل را بنویسید." /></label></div></details>
          </div>}

          {step === 4 && <div className="wizard-step-panel" aria-labelledby="wizard-step-four">
            <div className="wizard-step-heading"><span>۴</span><div><h3 id="wizard-step-four">حقوق، پرسش‌ها و انتشار</h3><p>پیش از ارسال به صف بررسی، حقوق و اطلاعات عمومی را یک‌بار مرور کنید.</p></div></div>
            <div className="wizard-field-grid three compensation-fields">
              <label><span>مبنای جبران خدمت</span><select value={data.compensationBasis} onChange={(event) => update('compensationBasis', event.target.value)}><option>مبلغ ثابت</option><option>بازه حقوق</option><option>توافقی</option><option>ساعتی</option><option>هر شیفت</option><option>درصدی</option></select></label>
              {data.compensationBasis === 'بازه حقوق' && <><label><span>حداقل · میلیون تومان</span><input inputMode="decimal" value={data.minimumCompensation} onChange={(event) => update('minimumCompensation', event.target.value)} placeholder="۲۸" /></label><label><span>حداکثر · میلیون تومان</span><input inputMode="decimal" value={data.maximumCompensation} onChange={(event) => update('maximumCompensation', event.target.value)} placeholder="۳۴" /></label></>}
              {['مبلغ ثابت', 'ساعتی', 'هر شیفت'].includes(data.compensationBasis) && <label><span>مبلغ · میلیون تومان</span><input inputMode="decimal" value={data.minimumCompensation} onChange={(event) => update('minimumCompensation', event.target.value)} placeholder="۳۰" /></label>}
              {data.compensationBasis === 'درصدی' && <label><span>درصد همکاری</span><input type="number" min="1" max="100" value={data.percentage} onChange={(event) => update('percentage', event.target.value)} placeholder="۵۰" /></label>}
              <label><span>دوره تسویه</span><select value={data.settlementPeriod} onChange={(event) => update('settlementPeriod', event.target.value)}><option>ماهانه</option><option>هر شیفت</option><option>روزانه</option><option>هر پرونده یا خدمت</option><option>توافقی</option></select></label>
            </div>
            <fieldset className="wizard-choice-fieldset"><legend>مزایا</legend><div className="wizard-choice-chips benefits">{benefitOptions.map((item) => <button type="button" key={item} className={data.benefits.includes(item) ? 'selected' : ''} onClick={() => toggleListItem('benefits', item)}>{data.benefits.includes(item) ? '✓ ' : '+ '}{item}</button>)}</div></fieldset>
            <div className="application-requirements"><label className="inline-check-row"><input type="checkbox" checked={data.resumeRequired} onChange={(event) => update('resumeRequired', event.target.checked)} /><span><strong>رزومه برای درخواست الزامی باشد</strong></span></label><label className="inline-check-row"><input type="checkbox" checked={data.credentialRequired} onChange={(event) => update('credentialRequired', event.target.checked)} /><span><strong>مدرک حرفه‌ای درخواست شود</strong></span></label></div>
            <div className="custom-questions"><div className="custom-questions-head"><div><strong>پرسش‌های سفارشی</strong><small>{data.questions.length.toLocaleString('fa-IR')} از ۱۰ پرسش</small></div></div><form onSubmit={addQuestion}><input value={questionDraft} onChange={(event) => setQuestionDraft(event.target.value)} placeholder="مثلاً چند سال سابقه کار در ICU دارید؟" /><button type="submit" disabled={!questionDraft.trim() || data.questions.length >= 10}>افزودن پرسش</button></form>{data.questions.map((item, index) => <div className="custom-question-row" key={`${item}-${index}`}><span>{(index + 1).toLocaleString('fa-IR')}</span><p>{item}</p><button type="button" aria-label={`حذف پرسش ${index + 1}`} onClick={() => update('questions', data.questions.filter((_, itemIndex) => itemIndex !== index))}>×</button></div>)}</div>
            <div className="publish-privacy-review"><span>حریم</span><div><strong>مرور حریم خصوصی</strong><p>در صفحه عمومی فقط نام مرکز، شهر، محله انتخابی و شرایط آگهی دیده می‌شود. نشانی دقیق، نام فرد تماس و شماره مرکز طبق سیاست درخواست داخلی مخفی می‌مانند.</p></div></div>
          </div>}

          {error && <div className="wizard-error" role="alert"><span>!</span>{error}</div>}
          <footer className="wizard-actions"><button className="wizard-cancel" type="button" onClick={onCancel}>بستن فرم</button><button className="wizard-draft" type="button" onClick={() => finish('draft')}>ذخیره پیش‌نویس</button><div>{step > 1 && <button className="wizard-back" type="button" onClick={() => { setStep((current) => Math.max(1, current - 1)); setError(''); }}>مرحله قبل</button>}{step < 4 ? <button className="primary-button" type="button" onClick={goNext}>ادامه به مرحله {Number(step + 1).toLocaleString('fa-IR')}</button> : <button className="primary-button" type="button" onClick={() => finish('review')}>{persistenceMode === 'operational' ? 'ارسال برای بررسی' : 'ارسال نمایشی برای بررسی'}</button>}</div></footer>
        </div>

        <aside className="wizard-preview" aria-label="پیش‌نمایش زنده آگهی">
          <div className="wizard-preview-head"><span>پیش‌نمایش زنده</span><strong>{completion.toLocaleString('fa-IR')}٪ کامل</strong></div>
          <article className="wizard-preview-card"><div className="job-card-top"><span className="pending">در انتظار بررسی</span>{data.openings > 1 && <span className="fresh">{data.openings.toLocaleString('fa-IR')} نفر</span>}</div><h3>{previewTitle}</h3><p>{organizationName}</p><div className="preview-job-facts"><span>{data.city}{data.district ? `، ${data.district}` : ''}</span><span>{data.employmentType} · {data.shift}</span><strong>{compensationLabel(data)}</strong></div>{data.showApproximateLocation && <span className="job-location-cue">◉ محدوده تقریبی روی نقشه</span>}<div className="preview-tags"><span>{data.primaryOccupation || 'حرفه اصلی'}</span>{data.specialty && <span>{data.specialty}</span>}{data.serviceLine && <span>{data.serviceLine}</span>}</div></article>
          <div className="wizard-preview-checks"><p><span className={data.primaryOccupation ? 'done' : ''}>{data.primaryOccupation ? '✓' : '۱'}</span>حرفه و عنوان</p><p><span className={data.city && data.employmentType ? 'done' : ''}>{data.city && data.employmentType ? '✓' : '۲'}</span>محل و زمان</p><p><span className={data.degree && data.responsibilities ? 'done' : ''}>{data.degree && data.responsibilities ? '✓' : '۳'}</span>شرایط حرفه‌ای</p><p><span className={data.compensationBasis ? 'done' : ''}>{data.compensationBasis ? '✓' : '۴'}</span>حقوق و انتشار</p></div>
          <div className="wizard-preview-note"><strong>{persistenceMode === 'operational' ? 'نسخه عملیاتی' : 'نسخه نمایشی'}</strong><p>{persistenceMode === 'operational' ? 'پیش‌نویس در مرکز شما ذخیره می‌شود؛ ارسال نهایی وارد صف بررسی خواهد شد.' : 'این فرم هنوز آگهی واقعی منتشر نمی‌کند و اطلاعات با تازه‌سازی پاک می‌شوند.'}</p></div>
        </aside>
      </div>
    </section>
  );
}
