'use client';

import { FormEvent, lazy, Suspense, useEffect, useMemo, useState } from 'react';
import UiIcon, { type UiIconName } from './ui-icon';
import type { DemoAccount, DemoRole } from './auth-onboarding';
import type { CandidateDashboardTab } from './candidate-dashboard';
import type { EmployerDashboardTab } from './employer-dashboard';
import type { AdminDashboardTab } from './admin-dashboard';
import type { HealthMarketKind } from './health-market';
import type { ApiSuccess, ApplicationFormResponse, CandidateProfileBundle, CreateApplicationBody } from '../lib/contracts/api-v1';
import type { Application } from '../lib/domain/model';
import { PUBLIC_JOB_SEEDS, type PublicJob, type PublicJobsResponse } from '../lib/contracts/public-jobs';
import { demoQuestionsForJob } from '../lib/contracts/application-questions';
import { recordProductEvent } from '../lib/application/analytics';
import { matchesIranLocationSelection } from '../lib/reference/iran-locations';
import useModalFocus from './use-modal-focus';

const AuthOnboarding = lazy(() => import('./auth-onboarding'));
const CandidateDashboard = lazy(() => import('./candidate-dashboard'));
const EmployerDashboard = lazy(() => import('./employer-dashboard'));
const AdminDashboard = lazy(() => import('./admin-dashboard'));
const IranAggregateMap = lazy(() => import('./iran-aggregate-map'));
const HealthMarket = lazy(() => import('./health-market'));
const ApplicationForm = lazy(() => import('./application-form'));
const IranCitySearchInput = lazy(() => import('./iran-location-fields').then((module) => ({ default: module.IranCitySearchInput })));

const categories: Array<{ id: string; label: string; detail: string; icon: UiIconName }> = [
  { id: 'پرستار', label: 'پرستاری', detail: 'بخش، شیفت و مراقبت', icon: 'heartbeat' },
  { id: 'پزشک', label: 'پزشکی', detail: 'عمومی و تخصصی', icon: 'stethoscope' },
  { id: 'پیراپزشکی', label: 'پیراپزشکی', detail: 'توان‌بخشی و تشخیصی', icon: 'first-aid' },
  { id: 'آزمایشگاه', label: 'آزمایشگاه', detail: 'فنی و نمونه‌گیری', icon: 'test-tube' },
  { id: 'داروساز', label: 'داروسازی', detail: 'مسئول فنی و مؤسس', icon: 'pill' },
  { id: 'دندانپزشک', label: 'دندان‌پزشکی', detail: 'درمان و دستیاری', icon: 'tooth' },
];

function FeatureLoader({ fullPage = false, label = 'در حال آماده‌سازی بخش…' }: { fullPage?: boolean; label?: string }) {
  const content = <div className="feature-loader" role="status" aria-live="polite"><span aria-hidden="true" /><p>{label}</p></div>;
  return fullPage ? <main className="feature-loader-page" aria-busy="true">{content}</main> : content;
}

function normalize(value: string) {
  return value
    .trim()
    .toLocaleLowerCase('fa')
    .replaceAll('ي', 'ی')
    .replaceAll('ك', 'ک')
    .replace(/[\u200c\s]+/g, ' ');
}

export default function Home() {
  const [jobs, setJobs] = useState<PublicJob[]>(() => [...PUBLIC_JOB_SEEDS]);
  const [jobsSource, setJobsSource] = useState<'loading' | PublicJobsResponse['source']>('loading');
  const [query, setQuery] = useState('');
  const [city, setCity] = useState('همه شهرها');
  const [submittedQuery, setSubmittedQuery] = useState('');
  const [submittedCity, setSubmittedCity] = useState('همه شهرها');
  const [pendingApplicationJobId, setPendingApplicationJobId] = useState<string | null>(null);
  const [marketOpen, setMarketOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [marketplaceKind, setMarketplaceKind] = useState<HealthMarketKind | null>(null);
  const [marketplaceListingId, setMarketplaceListingId] = useState<string | undefined>();
  const [openMarketConversation, setOpenMarketConversation] = useState(false);
  const [authFlow, setAuthFlow] = useState<{ open: boolean; intent: 'login' | DemoRole }>({ open: false, intent: 'login' });
  const [demoAccount, setDemoAccount] = useState<DemoAccount | null>(null);
  const [candidateDashboardOpen, setCandidateDashboardOpen] = useState(false);
  const [candidateDashboardTab, setCandidateDashboardTab] = useState<CandidateDashboardTab>('home');
  const [demoAppliedJob, setDemoAppliedJob] = useState<PublicJob | null>(null);
  const [employerDashboardOpen, setEmployerDashboardOpen] = useState(false);
  const [employerDashboardTab, setEmployerDashboardTab] = useState<EmployerDashboardTab>('home');
  const [adminDashboardOpen, setAdminDashboardOpen] = useState(false);
  const [adminDashboardTab, setAdminDashboardTab] = useState<AdminDashboardTab>('overview');
  const [notice, setNotice] = useState('');
  const [applicationSubmitting, setApplicationSubmitting] = useState(false);
  const [applicationForm, setApplicationForm] = useState<{
    job: PublicJob;
    mode: 'demo' | 'operational';
    questions: ApplicationFormResponse['questions'];
    resumeVersionId?: string;
    resumeLabel: string;
  } | null>(null);
  const mobileMenuRef = useModalFocus<HTMLElement>(() => setMobileMenuOpen(false), mobileMenuOpen);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const linkedMarket = params.get('market');
    if (linkedMarket !== 'equipment' && linkedMarket !== 'spaces') return;
    const timer = window.setTimeout(() => {
      setMarketplaceKind(linkedMarket);
      setMarketplaceListingId(params.get('listing') || undefined);
      setOpenMarketConversation(params.get('conversation') === '1');
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    fetch('/api/v1/jobs', { signal: controller.signal, cache: 'no-store' })
      .then((response) => response.ok ? response.json() as Promise<PublicJobsResponse> : Promise.reject(new Error('jobs unavailable')))
      .then((data) => {
        if (Array.isArray(data.jobs) && data.jobs.length > 0) setJobs(data.jobs);
        const linkedJobId = new URLSearchParams(window.location.search).get('job');
        if (linkedJobId && data.jobs.some((job) => job.id === linkedJobId)) setPendingApplicationJobId(linkedJobId);
        setJobsSource(data.source);
      })
      .catch((error: unknown) => {
        if (!(error instanceof DOMException && error.name === 'AbortError')) {
          setJobs([...PUBLIC_JOB_SEEDS]);
          const linkedJobId = new URLSearchParams(window.location.search).get('job');
          if (linkedJobId && PUBLIC_JOB_SEEDS.some((job) => job.id === linkedJobId)) setPendingApplicationJobId(linkedJobId);
          setJobsSource('demo_fallback');
        }
      });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    type MeData = {
      user: { mobileE164: string; accountRoles: Array<'candidate' | 'employer'> };
      staffRoles: Array<'admin' | 'moderator' | 'support'>;
      organizationMemberships: Array<{ organizationId: string; role: 'owner' | 'recruiter'; status: 'active' | 'invited' | 'revoked' }>;
    };
    fetch('/api/v1/me', { signal: controller.signal, cache: 'no-store' })
      .then((response) => response.ok ? response.json() as Promise<ApiSuccess<MeData>> : null)
      .then((result) => {
        if (!result || (!result.data.user.accountRoles.length && !result.data.staffRoles.length)) return;
        const availableRoles = result.data.user.accountRoles;
        const role: DemoRole = result.data.staffRoles.length
          ? 'admin'
          : availableRoles.includes('candidate') ? 'candidate' : 'employer';
        setDemoAccount((current) => current ?? {
          role,
          mobileE164: result.data.user.mobileE164,
          mode: 'operational',
          availableRoles,
          staffRoles: result.data.staffRoles,
          organizationId: result.data.organizationMemberships.find((membership) => membership.status === 'active')?.organizationId,
        });
      })
      .catch(() => undefined);
    return () => controller.abort();
  }, []);

  const filteredJobs = useMemo(() => {
    const needle = normalize(submittedQuery);
    return jobs.filter((job) => {
      const matchesCity = matchesIranLocationSelection(job.city, submittedCity);
      const haystack = normalize(`${job.title} ${job.category} ${job.employer}`);
      return matchesCity && (!needle || haystack.includes(needle));
    });
  }, [jobs, submittedCity, submittedQuery]);

  const latestJobs = filteredJobs.slice(0, 6);
  const pendingApplicationJob = pendingApplicationJobId ? jobs.find((job) => job.id === pendingApplicationJobId) : undefined;

  function runSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmittedQuery(query);
    setSubmittedCity(city);
    document.querySelector('#jobs')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function chooseCategory(category: string) {
    setQuery(category);
    setSubmittedQuery(category);
    setSubmittedCity('همه شهرها');
    document.querySelector('#jobs')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function openAuth(intent: 'login' | DemoRole) {
    setNotice('');
    setAuthFlow({ open: true, intent });
  }

  function completeDemoAccount(account: DemoAccount) {
    setDemoAccount(account);
    setNotice(account.role === 'candidate' ? 'پروفایل آزمایشی کارجو آماده شد.' : account.role === 'employer' ? 'پروفایل آزمایشی کارفرما آماده شد.' : 'پنل مدیریت آزمایشی آماده شد.');
  }

  async function startApplication(job: PublicJob) {
    recordProductEvent('application_started', { jobRef: job.id, surface: 'results_list' });
    if (demoAccount?.role !== 'candidate') {
      openAuth('candidate');
      return;
    }
    if (demoAccount.mode === 'operational') {
      setApplicationSubmitting(true);
      setNotice('در حال بررسی پروفایل و رزومه…');
      try {
        const profileResponse = await fetch('/api/v1/me/candidate-profile', { cache: 'no-store', headers: { Accept: 'application/json' } });
        const profileResult = await profileResponse.json() as ApiSuccess<CandidateProfileBundle> | { error?: { message?: string } };
        if (!profileResponse.ok || !('data' in profileResult)) throw new Error('error' in profileResult ? profileResult.error?.message : undefined);
        if (!profileResult.data.profile) {
          setNotice('پیش از ارسال درخواست، پروفایل حرفه‌ای‌تان را کامل کنید.');
          openCandidateDashboard('profile');
          return;
        }
        if (!profileResult.data.currentResume || !profileResult.data.applicationReady) {
          setNotice(profileResult.data.currentResume ? 'رزومه شما هنوز تأیید امنیتی نشده است.' : 'پیش از ارسال درخواست، یک رزومه اصلی لازم است.');
          openCandidateDashboard('resume');
          return;
        }
        const formResponse = await fetch(`/api/v1/jobs/${encodeURIComponent(job.id)}/application-form`, { cache: 'no-store', headers: { Accept: 'application/json' } });
        const formResult = await formResponse.json() as ApiSuccess<ApplicationFormResponse> | { error?: { message?: string } };
        if (!formResponse.ok || !('data' in formResult)) throw new Error('error' in formResult ? formResult.error?.message : undefined);
        setApplicationForm({
          job,
          mode: 'operational',
          questions: formResult.data.questions,
          resumeVersionId: profileResult.data.currentResume.version.id,
          resumeLabel: profileResult.data.currentResume.version.originalFilename,
        });
        setNotice('');
      } catch (error) {
        setNotice(error instanceof Error && error.message ? error.message : 'ثبت درخواست ممکن نشد. دوباره تلاش کنید.');
      } finally {
        setApplicationSubmitting(false);
      }
      return;
    }
    setApplicationForm({ job, mode: 'demo', questions: demoQuestionsForJob(job.id), resumeLabel: 'رزومه آزمایشی پروفایل' });
  }

  async function submitApplicationAnswers(answers: CreateApplicationBody['answers']) {
    if (!applicationForm) return;
    if (applicationForm.mode === 'operational') {
      if (!applicationForm.resumeVersionId) throw new Error('نسخه رزومه برای این درخواست آماده نیست.');
      const body: CreateApplicationBody = { resumeVersionId: applicationForm.resumeVersionId, answers };
      const response = await fetch(`/api/v1/jobs/${encodeURIComponent(applicationForm.job.id)}/applications`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify(body),
      });
      const result = await response.json() as ApiSuccess<Application> | { error?: { message?: string } };
      if (!response.ok || !('data' in result)) throw new Error('error' in result ? result.error?.message : undefined);
    } else {
      setDemoAppliedJob(applicationForm.job);
    }
    recordProductEvent('application_completed', { jobRef: applicationForm.job.id, surface: 'results_list' });
    setApplicationForm(null);
    setNotice(applicationForm.mode === 'operational' ? 'درخواست شما با پاسخ‌ها و نسخه ثابت رزومه ثبت شد.' : 'درخواست نمایشی ثبت شد؛ هیچ پاسخ یا فایلی ذخیره نشد.');
    openCandidateDashboard('applications');
  }

  function openCandidateDashboard(tab: CandidateDashboardTab = 'home') {
    setCandidateDashboardTab(tab);
    setCandidateDashboardOpen(true);
  }

  function openEmployerDashboard(tab: EmployerDashboardTab = 'home') {
    setEmployerDashboardTab(tab);
    setEmployerDashboardOpen(true);
  }

  function openAdminDashboard(tab: AdminDashboardTab = 'overview') {
    setAdminDashboardTab(tab);
    setAdminDashboardOpen(true);
  }

  function openCurrentAccount() {
    setMobileMenuOpen(false);
    if (demoAccount?.role === 'candidate') openCandidateDashboard();
    else if (demoAccount?.role === 'employer') openEmployerDashboard();
    else if (demoAccount?.role === 'admin') openAdminDashboard();
    else openAuth('login');
  }

  function switchDemoRole(role: DemoRole) {
    if (!demoAccount) return;
    if (demoAccount.mode === 'operational') {
      if (role === 'admin') {
        if (!demoAccount.staffRoles?.length) {
          setNotice('این نقش برای حساب عملیاتی شما فعال نیست.');
          return;
        }
        setDemoAccount({ ...demoAccount, role });
        setCandidateDashboardOpen(false);
        setEmployerDashboardOpen(false);
        setAdminDashboardTab('overview');
        setAdminDashboardOpen(true);
        return;
      }
      if (!demoAccount.availableRoles?.includes(role)) {
        setNotice('این نقش برای حساب عملیاتی شما فعال نیست.');
        return;
      }
      setDemoAccount({ ...demoAccount, role });
      setCandidateDashboardOpen(role === 'candidate');
      setEmployerDashboardOpen(role === 'employer');
      setAdminDashboardOpen(false);
      if (role === 'candidate') setCandidateDashboardTab('home');
      else setEmployerDashboardTab('home');
      return;
    }
    if (role === 'candidate') {
      setDemoAccount({ role: 'candidate', mobileE164: demoAccount.mobileE164, occupation: 'پرستاری', city: demoAccount.city || 'تهران' });
      setEmployerDashboardOpen(false);
      setAdminDashboardOpen(false);
      setCandidateDashboardTab('home');
      setCandidateDashboardOpen(true);
      return;
    }
    if (role === 'admin') {
      setDemoAccount({ role: 'admin', mobileE164: demoAccount.mobileE164, displayName: 'مدیر آزمایشی' });
      setCandidateDashboardOpen(false);
      setEmployerDashboardOpen(false);
      setAdminDashboardTab('overview');
      setAdminDashboardOpen(true);
      return;
    }
    setDemoAccount({ role: 'employer', mobileE164: demoAccount.mobileE164, displayName: 'درمانگاه سپیدار', city: demoAccount.city || 'تهران' });
    setCandidateDashboardOpen(false);
    setAdminDashboardOpen(false);
    setEmployerDashboardTab('home');
    setEmployerDashboardOpen(true);
  }

  function signOutAccount() {
    if (demoAccount?.mode === 'operational') {
      void fetch('/api/v1/auth/session', { method: 'DELETE', headers: { Accept: 'application/json' } });
    }
    setCandidateDashboardOpen(false);
    setEmployerDashboardOpen(false);
    setAdminDashboardOpen(false);
    setDemoAccount(null);
    setDemoAppliedJob(null);
    setApplicationForm(null);
    setNotice(demoAccount?.mode === 'operational' ? 'از حساب خارج شدید.' : 'از حساب آزمایشی خارج شدید.');
  }

  if (marketplaceKind) {
    return <Suspense fallback={<FeatureLoader fullPage label="در حال آماده‌سازی بازار سلامت…" />}><HealthMarket initialKind={marketplaceKind} initialListingId={marketplaceListingId} openConversationOnLoad={openMarketConversation} mode={demoAccount?.mode === 'operational' ? 'operational' : 'demo'} onBack={() => { setMarketplaceKind(null); setMarketplaceListingId(undefined); setOpenMarketConversation(false); }} /></Suspense>;
  }

  if (candidateDashboardOpen && demoAccount?.role === 'candidate') {
    return (
      <Suspense fallback={<FeatureLoader fullPage label="در حال آماده‌سازی داشبورد کارجو…" />}><CandidateDashboard
        account={demoAccount}
        activeTab={candidateDashboardTab}
        appliedJob={demoAppliedJob}
        onTabChange={setCandidateDashboardTab}
        onAccountChange={setDemoAccount}
        onBrowseJobs={() => setCandidateDashboardOpen(false)}
        onSwitchRole={() => switchDemoRole('employer')}
        onSignOut={signOutAccount}
      /></Suspense>
    );
  }

  if (employerDashboardOpen && demoAccount?.role === 'employer') {
    return (
      <Suspense fallback={<FeatureLoader fullPage label="در حال آماده‌سازی داشبورد کارفرما…" />}><EmployerDashboard
        account={demoAccount}
        activeTab={employerDashboardTab}
        onTabChange={setEmployerDashboardTab}
        onAccountChange={setDemoAccount}
        onBrowseJobs={() => setEmployerDashboardOpen(false)}
        onSwitchRole={() => switchDemoRole('candidate')}
        onSignOut={signOutAccount}
      /></Suspense>
    );
  }

  if (adminDashboardOpen && demoAccount?.role === 'admin') {
    return <Suspense fallback={<FeatureLoader fullPage label="در حال آماده‌سازی پنل مدیریت…" />}><AdminDashboard account={demoAccount} activeTab={adminDashboardTab} onTabChange={setAdminDashboardTab} onExit={() => setAdminDashboardOpen(false)} onSwitchRole={switchDemoRole} onSignOut={signOutAccount} /></Suspense>;
  }

  return (
    <main id="top">
      <a className="skip-link" href="#main-content">پرش به محتوای اصلی</a>
      <header className="site-header">
        <a className="brand" href="#top" aria-label="کاریابی سلامت، صفحه نخست">
          <span className="brand-mark" aria-hidden="true">+</span>
          <span>کاریابی سلامت</span>
        </a>
        <nav className="main-nav" aria-label="منوی اصلی">
          <a href="#jobs">فرصت‌های شغلی</a>
          <a href="#iran-map">نقشه ایران</a>
          <a href="#employers">برای کارفرمایان</a>
          <div className="market-menu">
            <button type="button" aria-expanded={marketOpen} aria-controls="market-navigation" onClick={() => setMarketOpen((open) => !open)}>
              نیازمندی‌های سلامت <span aria-hidden="true">⌄</span>
            </button>
            {marketOpen && (
              <div className="market-popover" id="market-navigation">
                <a href="#health-classifieds" onClick={() => setMarketplaceKind('equipment')}><strong>تجهیزات و ملزومات پزشکی</strong><small>آگهی فروش دستگاه و اقلام تخصصی</small></a>
                <a href="#health-classifieds" onClick={() => setMarketplaceKind('spaces')}><strong>مطب و فضاهای درمانی</strong><small>اجاره، فروش یا اشتراک فضای تخصصی</small></a>
              </div>
            )}
          </div>
        </nav>
        <div className="header-actions">
          <button className="mobile-menu-trigger" type="button" aria-label="بازکردن منوی اصلی" aria-expanded={mobileMenuOpen} aria-controls="mobile-site-navigation" onClick={() => setMobileMenuOpen(true)}><UiIcon name="menu" size={22} /></button>
          <button className="text-button" type="button" onClick={() => demoAccount?.role === 'candidate' ? openCandidateDashboard() : demoAccount?.role === 'employer' ? openEmployerDashboard() : demoAccount?.role === 'admin' ? openAdminDashboard() : openAuth('login')}>{demoAccount ? (demoAccount.displayName || 'پروفایل من') : 'ورود'}</button>
          <button className="primary-button compact" type="button" onClick={() => demoAccount?.role === 'employer' ? openEmployerDashboard('jobs') : openAuth('employer')}>ثبت آگهی</button>
        </div>
      </header>

      {mobileMenuOpen && (
        <div className="mobile-menu-overlay" onMouseDown={(event) => { if (event.currentTarget === event.target) setMobileMenuOpen(false); }}>
          <aside ref={mobileMenuRef} className="mobile-site-menu" id="mobile-site-navigation" role="dialog" aria-modal="true" aria-labelledby="mobile-menu-title" tabIndex={-1}>
            <header>
              <div><span className="brand-mark" aria-hidden="true">+</span><span><strong id="mobile-menu-title">کاریابی سلامت</strong><small>همه بخش‌ها، یک‌جا</small></span></div>
              <button type="button" aria-label="بستن منوی اصلی" onClick={() => setMobileMenuOpen(false)}><UiIcon name="close" size={22} /></button>
            </header>
            <nav aria-label="منوی موبایل سایت">
              <a href="#jobs" onClick={() => setMobileMenuOpen(false)}><span><UiIcon name="briefcase" size={21} /></span><strong>فرصت‌های شغلی</strong><UiIcon name="arrow-left" size={17} /></a>
              <a href="#iran-map" onClick={() => setMobileMenuOpen(false)}><span><UiIcon name="map-pin" size={21} /></span><strong>نقشه آگهی‌های ایران</strong><UiIcon name="arrow-left" size={17} /></a>
              <a href="#employers" onClick={() => setMobileMenuOpen(false)}><span><UiIcon name="buildings" size={21} /></span><strong>برای کارفرمایان</strong><UiIcon name="arrow-left" size={17} /></a>
            </nav>
            <section aria-labelledby="mobile-market-title">
              <p id="mobile-market-title">نیازمندی‌های سلامت</p>
              <button type="button" onClick={() => { setMobileMenuOpen(false); setMarketplaceKind('equipment'); }}><span><UiIcon name="storefront" size={21} /></span><strong>تجهیزات پزشکی</strong><small>فروش و واگذاری تخصصی</small></button>
              <button type="button" onClick={() => { setMobileMenuOpen(false); setMarketplaceKind('spaces'); }}><span><UiIcon name="buildings" size={21} /></span><strong>فضاهای درمانی</strong><small>اجاره، فروش و اشتراک</small></button>
            </section>
            <footer>
              <button className="secondary-button" type="button" onClick={openCurrentAccount}><UiIcon name="user" size={19} />{demoAccount ? 'داشبورد من' : 'ورود آزمایشی'}</button>
              <button className="primary-button" type="button" onClick={() => { setMobileMenuOpen(false); if (demoAccount?.role === 'employer') openEmployerDashboard('jobs'); else openAuth('employer'); }}><UiIcon name="plus" size={19} />ثبت فرصت شغلی</button>
            </footer>
          </aside>
        </div>
      )}

      <section className="hero" id="main-content" tabIndex={-1}>
        <div className="hero-copy">
          <p className="eyebrow"><span /> فرصت‌های معتبر برای کادر درمان</p>
          <h1>کار مناسب در حوزه سلامت، <em>روشن و بی‌دردسر</em></h1>
          <p className="hero-lead">از پرستاری و پیراپزشکی تا پزشکی، داروسازی و آزمایشگاه؛ فرصت‌ها را با اطلاعات روشن درباره شهر، شیفت و حقوق پیدا کنید.</p>
          <div className="hero-actions">
            <a className="primary-button" href="#jobs">جست‌وجوی فرصت</a>
            <button className="secondary-button" type="button" onClick={() => demoAccount?.role === 'employer' ? openEmployerDashboard() : openAuth('employer')}>نیرو می‌خواهم</button>
          </div>
        </div>
        <div className="hero-visual" aria-hidden="true" />
      </section>

      <form className="search-panel" id="job-search" onSubmit={runSearch} aria-label="جست‌وجوی فرصت شغلی">
        <label className="search-field">
          <span className="field-icon"><UiIcon name="magnifying-glass" size={23} /></span>
          <span className="sr-only">عنوان یا تخصص</span>
          <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="عنوان شغلی یا تخصص؛ مثل پرستار ICU" />
        </label>
        <label className="search-field city-field">
          <span className="field-icon"><UiIcon name="map-pin" size={23} /></span>
          <span className="sr-only">شهر</span>
          <Suspense fallback={<input aria-label="شهر" placeholder="در حال آماده‌سازی شهرها…" disabled />}>
            <IranCitySearchInput value={city} onChange={setCity} />
          </Suspense>
        </label>
        <button className="primary-button search-submit" type="submit">جست‌وجو</button>
      </form>

      <section className="trust-row" aria-label="مزیت‌های کاریابی سلامت">
        <article><span className="trust-icon"><UiIcon name="seal-check" /></span><div><strong>وضعیت تأیید روشن</strong><p>اعتبار هر مرکز را پیش از اقدام ببینید.</p></div></article>
        <article><span className="trust-icon"><UiIcon name="file-text" /></span><div><strong>درخواست داخل سایت</strong><p>پیگیری درخواست و مصاحبه در یک مسیر.</p></div></article>
        <article><span className="trust-icon"><UiIcon name="shield-check" /></span><div><strong>حریم خصوصی قابل کنترل</strong><p>نشانی دقیق فقط در زمان لازم نمایش داده می‌شود.</p></div></article>
      </section>

      <Suspense fallback={<FeatureLoader label="در حال آماده‌سازی نقشه ایران…" />}><IranAggregateMap /></Suspense>

      <section className="section categories-section" aria-labelledby="categories-title">
        <div className="section-head"><div><p className="section-kicker">شروع سریع</p><h2 id="categories-title">دسته‌های پرتقاضا</h2></div><p>حرفه خودتان را انتخاب کنید و مستقیم به فرصت‌های مرتبط برسید.</p></div>
        <div className="category-grid">
          {categories.map((category) => (
            <button key={category.id} className="category-card" type="button" onClick={() => chooseCategory(category.id)}>
              <span className="category-glyph"><UiIcon name={category.icon} size={25} /></span>
              <strong>{category.label}</strong>
              <small>{category.detail}</small>
            </button>
          ))}
        </div>
        <div className="category-classifieds" id="health-classifieds" aria-label="نیازمندی‌های تخصصی سلامت">
          <div><span>نیازمندی‌های سلامت</span><small>خرید و قرارداد داخل سایت انجام نمی‌شود</small></div>
          <button type="button" onClick={() => setMarketplaceKind('equipment')}><span className="classifieds-glyph"><UiIcon name="storefront" size={23} /></span><span><strong>تجهیزات و ملزومات پزشکی</strong><small>مشاهده آگهی‌های فروش</small></span><b><UiIcon name="arrow-left" size={19} /></b></button>
          <button type="button" onClick={() => setMarketplaceKind('spaces')}><span className="classifieds-glyph space"><UiIcon name="buildings" size={23} /></span><span><strong>مطب و فضاهای درمانی</strong><small>اجاره، فروش و اشتراک</small></span><b><UiIcon name="arrow-left" size={19} /></b></button>
        </div>
      </section>

      <section className="section jobs-section" id="jobs" aria-labelledby="jobs-title">
        <div className="section-head jobs-heading">
          <div><p className="section-kicker">فرصت‌های به‌روز</p><h2 id="jobs-title">شغل مناسب را روشن‌تر انتخاب کنید</h2><p>{filteredJobs.length ? `${filteredJobs.length.toLocaleString('fa-IR')} فرصت متناسب با جست‌وجوی شما` : 'فرصتی با این ترکیب پیدا نشد'}</p><small className="jobs-source-status">{jobsSource === 'loading' ? 'در حال به‌روزرسانی فرصت‌ها…' : jobsSource === 'persistent' ? 'اطلاعات پایدار به‌روز است' : 'پیش‌نمایش با داده‌های نمونه'}</small></div>
          <a className="secondary-button jobs-search-link" href="#job-search"><UiIcon name="magnifying-glass" size={19} />جست‌وجوی دقیق‌تر</a>
        </div>

        {pendingApplicationJob && (
          <aside className="pending-application-card" aria-label="ادامه ارسال درخواست">
            <span><UiIcon name="file-text" /></span>
            <div><strong>آماده ارسال درخواست برای «{pendingApplicationJob.title}» هستید</strong><p>{pendingApplicationJob.employer} · ابتدا شرایط آگهی را دیدید و حالا می‌توانید درخواست را ادامه دهید.</p></div>
            <button className="primary-button" type="button" disabled={applicationSubmitting} onClick={() => { setPendingApplicationJobId(null); void startApplication(pendingApplicationJob); }}>{applicationSubmitting ? 'در حال بررسی…' : 'ادامه درخواست'}</button>
          </aside>
        )}

        {filteredJobs.length === 0 ? (
          <div className="empty-state"><span><UiIcon name="magnifying-glass" size={44} /></span><h3>نتیجه‌ای پیدا نشد</h3><p>عنوان یا شهر را کمی گسترده‌تر انتخاب کنید.</p><button type="button" className="secondary-button" onClick={() => { setQuery(''); setCity('همه شهرها'); setSubmittedQuery(''); setSubmittedCity('همه شهرها'); }}>پاک‌کردن فیلترها</button></div>
        ) : (
          <div className="latest-jobs-grid">
            {latestJobs.map((job) => {
              const jobIcon = categories.find((category) => category.id === job.category)?.icon ?? 'stethoscope';
              return (
                <article className="latest-job-card" key={job.id}>
                  <div className="latest-job-card-top">
                    <span className="latest-job-icon"><UiIcon name={jobIcon} size={23} /></span>
                    <div className="job-card-badges"><span className={job.verified ? 'verified' : 'pending'}>{job.verified ? 'مرکز تأییدشده' : 'در انتظار بررسی'}</span>{job.fresh && <span className="fresh">جدید</span>}</div>
                  </div>
                  <h3>{job.title}</h3>
                  <p className="employer-name">{job.employer}</p>
                  <div className="job-meta"><span><UiIcon name="map-pin" size={17} />{job.city}، {job.district}</span><span>{job.schedule}</span></div>
                  {job.showApproximateLocation && <span className="job-location-cue"><UiIcon name="map-pin" size={16} /> محدوده تقریبی در جزئیات آگهی</span>}
                  <footer><strong>{job.salary}</strong><a href={`/jobs/${encodeURIComponent(job.id)}`} onClick={() => recordProductEvent('job_viewed', { jobRef: job.id, surface: 'results_list' })}>مشاهده فرصت <UiIcon name="arrow-left" size={18} /></a></footer>
                </article>
              );
            })}
          </div>
        )}
      </section>

      <section className="resume-band section">
        <div><span className="resume-icon">رز</span><div><h2>یک بار رزومه‌تان را کامل کنید</h2><p>برای فرصت‌های بعدی، درخواست را در کمتر از یک دقیقه بفرستید.</p></div></div>
        <button className="secondary-button on-blue" type="button" onClick={() => demoAccount?.role === 'candidate' ? openCandidateDashboard('resume') : openAuth('candidate')}>{demoAccount?.role === 'candidate' ? 'مدیریت رزومه' : 'ساخت رزومه رایگان'}</button>
      </section>

      <section className="employer-band" id="employers">
        <div><p className="section-kicker light">برای مراکز درمانی</p><h2>نیروی مناسب را بدون فرایند پیچیده پیدا کنید</h2><p>آگهی را مرحله‌به‌مرحله بسازید و درخواست‌ها، پیام‌ها و مصاحبه‌ها را یک‌جا پیگیری کنید.</p></div>
        <button className="secondary-button on-dark" type="button" onClick={() => demoAccount?.role === 'employer' ? openEmployerDashboard('jobs') : openAuth('employer')}>ثبت فرصت شغلی</button>
      </section>

      <footer><div className="brand footer-brand"><span className="brand-mark">+</span><span>کاریابی سلامت</span></div><p>مرجع تخصصی فرصت‌های شغلی حوزه سلامت در ایران</p><nav aria-label="پیوندهای پایین صفحه"><a href="#">حریم خصوصی</a><a href="#">قوانین</a><a href="#">گزارش تخلف</a><a href="#">پشتیبانی</a></nav></footer>
      {notice && <div className="demo-notice" role="status"><span>{notice}</span><button type="button" onClick={() => setNotice('')} aria-label="بستن پیام">×</button></div>}
      {applicationForm && <Suspense fallback={<div className="feature-loader-toast" role="status">در حال آماده‌سازی فرم درخواست…</div>}><ApplicationForm jobTitle={applicationForm.job.title} employer={applicationForm.job.employer} mode={applicationForm.mode} questions={applicationForm.questions} resumeLabel={applicationForm.resumeLabel} onClose={() => setApplicationForm(null)} onSubmit={submitApplicationAnswers} /></Suspense>}
      {authFlow.open && <Suspense fallback={<div className="feature-loader-toast" role="status">در حال آماده‌سازی ورود آزمایشی…</div>}><AuthOnboarding intent={authFlow.intent} onClose={() => setAuthFlow((current) => ({ ...current, open: false }))} onComplete={completeDemoAccount} onContinue={(role) => { if (role === 'candidate') openCandidateDashboard(); else if (role === 'employer') openEmployerDashboard(); else openAdminDashboard(); }} /></Suspense>}
    </main>
  );
}
