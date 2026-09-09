'use client';

import { FormEvent, useMemo, useState } from 'react';
import useModalFocus from './use-modal-focus';
import { IranLocationFields } from './iran-location-fields';

export type DemoRole = 'candidate' | 'employer' | 'admin';

export interface DemoAccount {
  role: DemoRole;
  mobileE164: string;
  mode?: 'demo' | 'operational';
  availableRoles?: Array<'candidate' | 'employer'>;
  staffRoles?: Array<'admin' | 'moderator' | 'support'>;
  organizationId?: string;
  displayName?: string;
  occupation?: string;
  city?: string;
}

type Intent = 'login' | DemoRole;
type Step = 'mobile' | 'otp' | 'role' | 'candidate_profile' | 'employer_profile' | 'done';

interface AuthOnboardingProps {
  intent: Intent;
  onClose: () => void;
  onComplete: (account: DemoAccount) => void;
  onContinue?: (role: DemoRole) => void;
}

const DEMO_OTP = '12345';

function latinDigits(value: string) {
  const persian = '۰۱۲۳۴۵۶۷۸۹';
  const arabic = '٠١٢٣٤٥٦٧٨٩';
  return value.replace(/[۰-۹٠-٩]/g, (digit) => {
    const persianIndex = persian.indexOf(digit);
    return String(persianIndex >= 0 ? persianIndex : arabic.indexOf(digit));
  });
}

export default function AuthOnboarding({ onClose, onComplete, onContinue }: AuthOnboardingProps) {
  const [step, setStep] = useState<Step>('mobile');
  const [mobile, setMobile] = useState('');
  const [mobileE164, setMobileE164] = useState('');
  const [otp, setOtp] = useState('');
  const [role, setRole] = useState<DemoRole | null>(null);
  const [displayName, setDisplayName] = useState('');
  const [occupation, setOccupation] = useState('');
  const [city, setCity] = useState('');
  const [organizationName, setOrganizationName] = useState('');
  const [error, setError] = useState('');
  const dialogRef = useModalFocus<HTMLElement>(onClose);

  const progress = useMemo(() => {
    if (step === 'mobile') return 1;
    if (step === 'otp' || step === 'role') return 2;
    return 3;
  }, [step]);

  function submitMobile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const digits = latinDigits(mobile).replace(/\D/g, '');
    if (!/^09\d{9}$/.test(digits)) {
      setError('یک شماره آزمایشی ۱۱رقمی با ۰۹ وارد کنید؛ مثل ۰۹۱۲۱۲۳۴۵۶۷.');
      return;
    }
    setMobileE164(`+98${digits.slice(1)}`);
    setError('');
    setStep('otp');
  }

  function verifyOtp(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (latinDigits(otp).replace(/\D/g, '') !== DEMO_OTP) {
      setError('کد آزمایشی درست نیست. کد ۱۲۳۴۵ را وارد کنید.');
      return;
    }
    setError('');
    setRole(null);
    setStep('role');
  }

  function chooseRole(nextRole: DemoRole) {
    setRole(nextRole);
    if (nextRole === 'admin') {
      onComplete({ role: 'admin', mobileE164, displayName: 'مدیر آزمایشی' });
      setStep('done');
      return;
    }
    setStep(nextRole === 'candidate' ? 'candidate_profile' : 'employer_profile');
  }

  function finishCandidate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!occupation || !city) {
      setError('حرفه و شهر را انتخاب کنید.');
      return;
    }
    setError('');
    onComplete({ role: 'candidate', mobileE164, displayName: displayName.trim() || undefined, occupation, city });
    setStep('done');
  }

  function finishEmployer(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!organizationName.trim() || !city) {
      setError('نام مرکز و شهر را وارد کنید.');
      return;
    }
    setError('');
    onComplete({ role: 'employer', mobileE164, displayName: organizationName.trim(), city });
    setStep('done');
  }

  const doneTitle = role === 'admin' ? 'پنل مدیریت نمایشی آماده است' : role === 'employer' ? 'پروفایل اولیه مرکز آماده شد' : 'پروفایل اولیه شما آماده شد';

  return (
    <div className="auth-overlay" onMouseDown={(event) => { if (event.currentTarget === event.target) onClose(); }}>
      <section ref={dialogRef} className="auth-dialog" role="dialog" aria-modal="true" aria-labelledby="auth-title" tabIndex={-1}>
        <div className="auth-dialog-top">
          <div>
            <span className="demo-chip">ورود آزمایشی</span>
            <p>حساب یا نشست واقعی ساخته نمی‌شود</p>
          </div>
          <button className="auth-close" type="button" onClick={onClose} aria-label="بستن پنجره ورود">×</button>
        </div>

        <div className="auth-progress" aria-label={`مرحله ${progress} از ۳`}>
          {[1, 2, 3].map((item) => <span key={item} className={item <= progress ? 'active' : ''} />)}
        </div>

        {step === 'mobile' && (
          <form className="auth-form" onSubmit={submitMobile}>
            <div className="auth-heading"><span className="auth-glyph">۰۹</span><div><h2 id="auth-title">ورود آزمایشی</h2><p>هر شماره ۱۱رقمی با ۰۹ برای تست پذیرفته می‌شود.</p></div></div>
            <label><span>شماره آزمایشی</span><input autoFocus inputMode="tel" autoComplete="off" value={mobile} onChange={(event) => setMobile(event.target.value)} placeholder="۰۹۱۲۱۲۳۴۵۶۷" /></label>
            {error && <p className="auth-error" role="alert">{error}</p>}
            <button className="primary-button full" type="submit">دریافت کد ورود</button>
            <p className="auth-privacy">پیامکی ارسال نمی‌شود، حسابی ساخته نمی‌شود و شماره با تازه‌سازی صفحه پاک خواهد شد.</p>
          </form>
        )}

        {step === 'otp' && (
          <form className="auth-form" onSubmit={verifyOtp}>
            <div className="auth-heading"><span className="auth-glyph">•••</span><div><h2 id="auth-title">کد ورود را وارد کنید</h2><p>شماره ثبت‌شده: <bdi>{mobile}</bdi></p></div></div>
            <div className="demo-code"><span>کد ثابت تست</span><strong>۱۲۳۴۵</strong></div>
            <label><span>کد پنج‌رقمی</span><input autoFocus inputMode="numeric" autoComplete="one-time-code" maxLength={5} value={otp} onChange={(event) => setOtp(event.target.value)} placeholder="۱۲۳۴۵" /></label>
            {error && <p className="auth-error" role="alert">{error}</p>}
            <button className="primary-button full" type="submit">تأیید و ادامه</button>
            <button className="auth-back" type="button" onClick={() => { setStep('mobile'); setError(''); }}>اصلاح شماره موبایل</button>
          </form>
        )}

        {step === 'role' && (
          <div className="auth-form">
            <div className="auth-heading"><span className="auth-glyph">↔</span><div><h2 id="auth-title">کدام تجربه را می‌خواهید ببینید؟</h2><p>هر بار ورود یا تازه‌سازی می‌توانید دوباره انتخاب کنید.</p></div></div>
            <div className="role-choice-grid">
              <button type="button" onClick={() => chooseRole('candidate')}><span>کار</span><strong>دنبال کار هستم</strong><small>پروفایل و رزومه می‌سازم</small></button>
              <button type="button" onClick={() => chooseRole('employer')}><span>نیرو</span><strong>نیرو می‌خواهم</strong><small>مرکز و آگهی ثبت می‌کنم</small></button>
              <button className="admin-role-choice" type="button" onClick={() => chooseRole('admin')}><span>مد</span><strong>مدیریت سامانه را می‌بینم</strong><small>فقط پیش‌نمایش صف‌ها؛ بدون دسترسی مدیریتی واقعی</small></button>
            </div>
          </div>
        )}

        {step === 'candidate_profile' && (
          <form className="auth-form" onSubmit={finishCandidate}>
            <div className="auth-heading"><span className="auth-glyph">رز</span><div><h2 id="auth-title">پروفایل اولیه کارجو</h2><p>دو انتخاب اصلی برای دیدن فرصت‌های مناسب.</p></div></div>
            <label><span>نام نمایشی <small>اختیاری</small></span><input value={displayName} onChange={(event) => setDisplayName(event.target.value)} placeholder="مثلاً سارا محمدی" /></label>
            <div className="auth-fields-row">
              <label><span>حرفه</span><select value={occupation} onChange={(event) => setOccupation(event.target.value)}><option value="">انتخاب حرفه</option><option>پرستاری</option><option>پزشکی</option><option>پیراپزشکی</option><option>علوم آزمایشگاهی</option><option>داروسازی</option><option>دندان‌پزشکی</option></select></label>
              <IranLocationFields city={city} onCityChange={setCity} required />
            </div>
            {error && <p className="auth-error" role="alert">{error}</p>}
            <button className="primary-button full" type="submit">ساخت پروفایل اولیه</button>
          </form>
        )}

        {step === 'employer_profile' && (
          <form className="auth-form" onSubmit={finishEmployer}>
            <div className="auth-heading"><span className="auth-glyph">+</span><div><h2 id="auth-title">پروفایل اولیه کارفرما</h2><p>برای شروع، نام مرکز و شهر کافی است.</p></div></div>
            <label><span>نام مرکز</span><input value={organizationName} onChange={(event) => setOrganizationName(event.target.value)} placeholder="مثلاً درمانگاه سپیدار" /></label>
            <div className="auth-fields-row"><IranLocationFields city={city} onCityChange={setCity} required /></div>
            {error && <p className="auth-error" role="alert">{error}</p>}
            <button className="primary-button full" type="submit">ادامه به ثبت مرکز</button>
          </form>
        )}

        {step === 'done' && (
          <div className="auth-form auth-done">
            <span className="done-mark">✓</span>
            <h2 id="auth-title">{doneTitle}</h2>
            <p>این انتخاب فقط در حافظه همین صفحه است؛ حسابی ساخته نشده و هر سه نقش قابل آزمایش‌اند.</p>
            <button className="primary-button full" type="button" onClick={() => { onClose(); if (role) onContinue?.(role); }}>{role === 'admin' ? 'ورود به پنل مدیریت آزمایشی' : role === 'employer' ? 'مشاهده بخش کارفرمایان' : 'ورود به داشبورد کارجو'}</button>
          </div>
        )}
      </section>
    </div>
  );
}
