'use client';

import { ChangeEvent, FormEvent, lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { DemoAccount } from './auth-onboarding';
import type { ApiSuccess, CandidateProfileBundle, CreateResumeVersionBody, CreateUploadTicketBody, UpdateCandidateApplicationBody, UpdateCandidateProfileBody } from '../lib/contracts/api-v1';
import type { CandidateCredentialView, CandidateCredentialWorkspace, ReviewableCredentialType } from '../lib/contracts/credentials';
import type { ApplicationWorkflowItem } from '../lib/contracts/providers';
import { downloadPrivateResource } from './private-download';
import { IranLocationFields } from './iran-location-fields';
import UiIcon, { type UiIconName } from './ui-icon';

const ApplicationEngagement = lazy(() => import('./application-engagement'));
const InAppNotifications = lazy(() => import('./in-app-notifications'));

export type CandidateDashboardTab = 'home' | 'applications' | 'resume' | 'profile';

type DashboardApplication = {
  id: string;
  title: string;
  employer: string;
  city: string;
  status: 'sent' | 'seen' | 'review' | 'interview' | 'selected' | 'rejected' | 'withdrawn';
  rawStatus: ApplicationWorkflowItem['application']['status'];
  hiringConfirmation: ApplicationWorkflowItem['application']['hiringConfirmation'];
  statusLabel: string;
  date: string;
  nextStep: string;
};

type AppliedJob = {
  id: string;
  title: string;
  employer: string;
  city: string;
};

interface CandidateDashboardProps {
  account: DemoAccount;
  activeTab: CandidateDashboardTab;
  appliedJob?: AppliedJob | null;
  onTabChange: (tab: CandidateDashboardTab) => void;
  onAccountChange: (account: DemoAccount) => void;
  onBrowseJobs: () => void;
  onSwitchRole: () => void;
  onSignOut: () => void;
}

const sampleApplications: DashboardApplication[] = [
  { id: 'sample-interview', title: 'پرستار بخش ICU', employer: 'بیمارستان سپیدار', city: 'تهران', status: 'interview', rawStatus: 'interview_proposed', hiringConfirmation: 'not_applicable', statusLabel: 'پیشنهاد مصاحبه', date: 'امروز، ۱۰:۳۰', nextStep: 'دو زمان پیشنهادی برای مصاحبه دارید.' },
  { id: 'sample-review', title: 'پرستار کلینیک', employer: 'کلینیک تخصصی آریا', city: 'تهران', status: 'review', rawStatus: 'under_review', hiringConfirmation: 'not_applicable', statusLabel: 'در حال بررسی', date: '۲ روز پیش', nextStep: 'مرکز در حال بررسی رزومه شماست.' },
  { id: 'sample-seen', title: 'کارشناس مراقبت در منزل', employer: 'مرکز سلامت مهر', city: 'کرج', status: 'seen', rawStatus: 'viewed', hiringConfirmation: 'not_applicable', statusLabel: 'دیده‌شده', date: '۵ روز پیش', nextStep: 'درخواست توسط مسئول استخدام دیده شده است.' },
];

const statusPresentation: Record<ApplicationWorkflowItem['application']['status'], Pick<DashboardApplication, 'status' | 'statusLabel' | 'nextStep'>> = {
  submitted: { status: 'sent', statusLabel: 'ارسال‌شده', nextStep: 'درخواست ثبت شده و منتظر مشاهده مرکز است.' },
  viewed: { status: 'seen', statusLabel: 'دیده‌شده', nextStep: 'مرکز درخواست شما را دیده است.' },
  under_review: { status: 'review', statusLabel: 'در حال بررسی', nextStep: 'رزومه شما در حال بررسی است.' },
  interview_proposed: { status: 'interview', statusLabel: 'پیشنهاد مصاحبه', nextStep: 'مرکز برای مصاحبه اقدام کرده است.' },
  interview_scheduled: { status: 'interview', statusLabel: 'مصاحبه تنظیم‌شده', nextStep: 'زمان مصاحبه تنظیم شده است.' },
  selected: { status: 'selected', statusLabel: 'انتخاب‌شده', nextStep: 'نتیجه انتخاب را بررسی و تأیید کنید.' },
  rejected: { status: 'rejected', statusLabel: 'ردشده', nextStep: 'این درخواست از فرایند استخدام خارج شده است.' },
  withdrawn: { status: 'withdrawn', statusLabel: 'انصراف‌داده', nextStep: 'شما از این درخواست انصراف داده‌اید.' },
};

function mapWorkflowApplication(item: ApplicationWorkflowItem): DashboardApplication {
  const presentation = statusPresentation[item.application.status];
  return {
    id: item.application.id,
    title: item.job.title,
    employer: item.job.organizationName,
    city: item.job.cityName,
    rawStatus: item.application.status,
    hiringConfirmation: item.application.hiringConfirmation,
    date: new Date(item.application.updatedAt).toLocaleDateString('fa-IR'),
    ...presentation,
  };
}

const navItems: Array<{ id: CandidateDashboardTab; label: string; icon: UiIconName }> = [
  { id: 'home', label: 'خانه', icon: 'home' },
  { id: 'applications', label: 'درخواست‌ها', icon: 'clipboard-check' },
  { id: 'resume', label: 'رزومه', icon: 'file-text' },
  { id: 'profile', label: 'پروفایل', icon: 'user' },
];

const employmentValues: Record<string, NonNullable<UpdateCandidateProfileBody['preferredEmploymentTypes']>[number]> = {
  'تمام‌وقت': 'full_time',
  'پاره‌وقت': 'part_time',
  'شیفتی': 'per_shift',
  'درصدی': 'percentage_based',
};
const employmentLabels = Object.fromEntries(Object.entries(employmentValues).map(([label, value]) => [value, label]));
const shiftValues: Record<string, NonNullable<UpdateCandidateProfileBody['preferredShifts']>[number]> = {
  'شیفت چرخشی': 'rotating',
  'صبح': 'morning',
  'عصر': 'evening',
  'شب': 'night',
  'شناور': 'flexible',
};
const shiftLabels = Object.fromEntries(Object.entries(shiftValues).map(([label, value]) => [value, label]));

function initials(name?: string) {
  if (!name?.trim()) return 'کج';
  return name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]).join('');
}

function DashboardNav({ activeTab, onTabChange }: Pick<CandidateDashboardProps, 'activeTab' | 'onTabChange'>) {
  return (
    <nav className="dashboard-nav" aria-label="بخش‌های داشبورد کارجو">
      {navItems.map((item) => (
        <button key={item.id} className={activeTab === item.id ? 'active' : ''} type="button" onClick={() => onTabChange(item.id)} aria-current={activeTab === item.id ? 'page' : undefined}>
          <span aria-hidden="true"><UiIcon name={item.icon} size={19} /></span>{item.label}
        </button>
      ))}
    </nav>
  );
}

export default function CandidateDashboard({ account, activeTab, appliedJob, onTabChange, onAccountChange, onBrowseJobs, onSwitchRole, onSignOut }: CandidateDashboardProps) {
  const isOperational = account.mode === 'operational';
  const [resumeFile, setResumeFile] = useState<File | null>(null);
  const [applicationFilter, setApplicationFilter] = useState<'all' | 'active' | 'interview'>('all');
  const [displayName, setDisplayName] = useState(account.displayName ?? '');
  const [occupation, setOccupation] = useState(account.occupation ?? '');
  const [city, setCity] = useState(account.city ?? '');
  const [shift, setShift] = useState('شیفت چرخشی');
  const [employmentType, setEmploymentType] = useState('تمام‌وقت');
  const [expectedSalary, setExpectedSalary] = useState('۳۰ تا ۳۵ میلیون تومان');
  const [profileMessage, setProfileMessage] = useState('');
  const [resumeError, setResumeError] = useState('');
  const [resumeMessage, setResumeMessage] = useState('');
  const [resumeUploadState, setResumeUploadState] = useState<'idle' | 'hashing' | 'uploading' | 'saving'>('idle');
  const [credentials, setCredentials] = useState<CandidateCredentialView[]>([]);
  const [credentialState, setCredentialState] = useState<'idle' | 'loading' | 'ready' | 'error'>(() => isOperational ? 'loading' : 'idle');
  const [credentialUploadState, setCredentialUploadState] = useState<'idle' | 'hashing' | 'uploading' | 'saving'>('idle');
  const [credentialDraft, setCredentialDraft] = useState<{ type: ReviewableCredentialType; label: string; licenseNumber: string; expiresOn: string }>({ type: 'professional_license', label: '', licenseNumber: '', expiresOn: '' });
  const [credentialEditingId, setCredentialEditingId] = useState<string | null>(null);
  const [credentialMessage, setCredentialMessage] = useState('');
  const [operationalItems, setOperationalItems] = useState<ApplicationWorkflowItem[]>([]);
  const [operationalProfile, setOperationalProfile] = useState<CandidateProfileBundle | null>(null);
  const [operationalState, setOperationalState] = useState<'idle' | 'loading' | 'ready' | 'error'>(() => isOperational ? 'loading' : 'idle');
  const [profileState, setProfileState] = useState<'idle' | 'loading' | 'ready' | 'error'>(() => isOperational ? 'loading' : 'idle');
  const [engagementTarget, setEngagementTarget] = useState<{ id: string; tab: 'messages' | 'interview' } | null>(null);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [engagementRefresh, setEngagementRefresh] = useState(0);

  useEffect(() => {
    if (!isOperational) return;
    const controller = new AbortController();
    fetch('/api/v1/me/applications', { signal: controller.signal, cache: 'no-store' })
      .then((response) => response.ok ? response.json() as Promise<ApiSuccess<ApplicationWorkflowItem[]>> : Promise.reject(new Error('applications unavailable')))
      .then((result) => { setOperationalItems(result.data); setOperationalState('ready'); })
      .catch((error: unknown) => {
        if (!(error instanceof DOMException && error.name === 'AbortError')) setOperationalState('error');
      });
    return () => controller.abort();
  }, [engagementRefresh, isOperational]);

  useEffect(() => {
    if (!isOperational) return;
    const controller = new AbortController();
    fetch('/api/v1/me/candidate-profile', { signal: controller.signal, cache: 'no-store' })
      .then((response) => response.ok ? response.json() as Promise<ApiSuccess<CandidateProfileBundle>> : Promise.reject(new Error('profile unavailable')))
      .then((result) => {
        const profile = result.data.profile;
        setOperationalProfile(result.data);
        if (profile) {
          setDisplayName(profile.displayName ?? '');
          setOccupation(profile.occupationId);
          setCity(profile.preferredCityIds[0] ?? '');
          setEmploymentType(employmentLabels[profile.preferredEmploymentTypes[0] ?? ''] ?? 'تمام‌وقت');
          setShift(shiftLabels[profile.preferredShifts[0] ?? ''] ?? 'شیفت چرخشی');
          setExpectedSalary(profile.expectedCompensation?.displayText ?? 'توافقی');
        }
        setProfileState('ready');
      })
      .catch((error: unknown) => {
        if (!(error instanceof DOMException && error.name === 'AbortError')) setProfileState('error');
      });
    return () => controller.abort();
  }, [isOperational]);

  useEffect(() => {
    if (!isOperational) return;
    const controller = new AbortController();
    fetch('/api/v1/me/credentials', { signal: controller.signal, cache: 'no-store', headers: { Accept: 'application/json' } })
      .then(async (response) => {
        const result = await response.json() as ApiSuccess<CandidateCredentialWorkspace> | { error?: { message?: string } };
        if (!response.ok || !('data' in result)) throw new Error('error' in result ? result.error?.message : 'credentials unavailable');
        return result.data;
      })
      .then((workspace) => { setCredentials(workspace.credentials); setCredentialState('ready'); })
      .catch((error: unknown) => {
        if (!(error instanceof DOMException && error.name === 'AbortError')) setCredentialState('error');
      });
    return () => controller.abort();
  }, [isOperational]);

  const applications = useMemo(() => {
    const current: DashboardApplication[] = isOperational ? operationalItems.map(mapWorkflowApplication) : appliedJob ? [{
      id: `current-${appliedJob.id}`,
      title: appliedJob.title,
      employer: appliedJob.employer,
      city: appliedJob.city,
      status: 'sent',
      rawStatus: 'submitted',
      hiringConfirmation: 'not_applicable',
      statusLabel: 'ارسال‌شده',
      date: 'همین حالا',
      nextStep: 'درخواست نمایشی ثبت شد و منتظر مشاهده مرکز است.',
    }, ...sampleApplications] : sampleApplications;

    if (applicationFilter === 'interview') return current.filter((item) => item.status === 'interview');
    if (applicationFilter === 'active') return current.filter((item) => !['rejected', 'withdrawn', 'selected'].includes(item.status));
    return current;
  }, [appliedJob, applicationFilter, isOperational, operationalItems]);

  const operationalResume = operationalProfile?.currentResume;
  const hasResume = isOperational ? Boolean(operationalResume) : Boolean(resumeFile);
  const resumeName = isOperational ? operationalResume?.version.originalFilename : resumeFile?.name;
  const profilePercent = isOperational ? operationalProfile?.profile?.completionPercent ?? 0 : resumeFile ? 82 : 64;
  const resumeStatusLabel = isOperational
    ? operationalResume?.scanStatus === 'clean' ? 'آماده درخواست' : operationalResume ? 'در حال بررسی' : 'ثبت‌نشده'
    : 'اختیاری';
  const resumeUploading = resumeUploadState !== 'idle';
  const firstName = account.displayName?.trim().split(/\s+/)[0] || 'همراه';

  async function chooseResume(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    if (file.type !== 'application/pdf' && !file.name.toLocaleLowerCase('fa').endsWith('.pdf')) {
      setResumeError('فقط فایل PDF پذیرفته می‌شود.');
      event.target.value = '';
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setResumeError('حجم فایل باید کمتر از ۵ مگابایت باشد.');
      event.target.value = '';
      return;
    }
    if (!isOperational) {
      setResumeFile(file);
      setResumeError('');
      return;
    }
    if (!operationalProfile?.profile) {
      setResumeError('پیش از بارگذاری رزومه، پروفایل حرفه‌ای را کامل کنید.');
      event.target.value = '';
      return;
    }
    setResumeError('');
    setResumeMessage('در حال آماده‌سازی امن فایل…');
    setResumeUploadState('hashing');
    try {
      const bytes = await file.arrayBuffer();
      const digest = await crypto.subtle.digest('SHA-256', bytes);
      const sha256 = Array.from(new Uint8Array(digest), (item) => item.toString(16).padStart(2, '0')).join('');
      const ticketBody: CreateUploadTicketBody = {
        purpose: 'resume',
        filename: file.name,
        contentType: 'application/pdf',
        sizeBytes: file.size,
        sha256,
      };
      const ticketResponse = await fetch('/api/v1/private-files/upload-tickets', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify(ticketBody),
      });
      const ticketResult = await ticketResponse.json() as ApiSuccess<{ fileId: string; uploadUrl: string; expiresAt: string }> | { error?: { message?: string } };
      if (!ticketResponse.ok || !('data' in ticketResult)) throw new Error('error' in ticketResult ? ticketResult.error?.message : undefined);
      setResumeUploadState('uploading');
      setResumeMessage('در حال بارگذاری و بررسی فایل…');
      const uploadResponse = await fetch(ticketResult.data.uploadUrl, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/pdf', Accept: 'application/json' },
        body: bytes,
      });
      const uploadResult = await uploadResponse.json() as ApiSuccess<{ fileId: string; scanStatus: 'clean' }> | { error?: { message?: string } };
      if (!uploadResponse.ok || !('data' in uploadResult)) throw new Error('error' in uploadResult ? uploadResult.error?.message : undefined);
      setResumeUploadState('saving');
      setResumeMessage('در حال ساخت نسخه جاری رزومه…');
      const versionBody: CreateResumeVersionBody = { fileId: uploadResult.data.fileId };
      const versionResponse = await fetch('/api/v1/me/resumes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify(versionBody),
      });
      const versionResult = await versionResponse.json() as ApiSuccess<CandidateProfileBundle> | { error?: { message?: string } };
      if (!versionResponse.ok || !('data' in versionResult)) throw new Error('error' in versionResult ? versionResult.error?.message : undefined);
      setOperationalProfile(versionResult.data);
      setResumeMessage('نسخه جاری رزومه با موفقیت و به‌صورت خصوصی ثبت شد.');
    } catch (error) {
      setResumeMessage('');
      setResumeError(error instanceof Error && error.message ? error.message : 'بارگذاری رزومه ممکن نشد. دوباره تلاش کنید.');
    } finally {
      setResumeUploadState('idle');
      event.target.value = '';
    }
  }

  async function chooseCredentialEvidence(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!isOperational) {
      setCredentialMessage('فایل فقط در این پیش‌نمایش انتخاب شد و جایی ارسال نمی‌شود.');
      event.target.value = '';
      return;
    }
    if (!operationalProfile?.profile) {
      setCredentialMessage('پیش از ثبت مدرک، پروفایل حرفه‌ای را کامل کنید.');
      event.target.value = '';
      return;
    }
    if (!credentialDraft.label.trim()) {
      setCredentialMessage('ابتدا عنوان مدرک را وارد کنید.');
      event.target.value = '';
      return;
    }
    const allowed = ['application/pdf', 'image/jpeg', 'image/png'];
    if (!allowed.includes(file.type) || file.size > 8 * 1024 * 1024) {
      setCredentialMessage('مدرک باید PDF، JPEG یا PNG و حداکثر ۸ مگابایت باشد.');
      event.target.value = '';
      return;
    }
    setCredentialMessage('در حال آماده‌سازی امن مدرک…');
    setCredentialUploadState('hashing');
    try {
      const bytes = await file.arrayBuffer();
      const digest = await crypto.subtle.digest('SHA-256', bytes);
      const sha256 = Array.from(new Uint8Array(digest), (item) => item.toString(16).padStart(2, '0')).join('');
      const ticketResponse = await fetch('/api/v1/private-files/upload-tickets', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
          purpose: 'professional_credential',
          filename: file.name,
          contentType: file.type,
          sizeBytes: file.size,
          sha256,
        } satisfies CreateUploadTicketBody),
      });
      const ticketResult = await ticketResponse.json() as ApiSuccess<{ fileId: string; uploadUrl: string }> | { error?: { message?: string } };
      if (!ticketResponse.ok || !('data' in ticketResult)) throw new Error('error' in ticketResult ? ticketResult.error?.message : 'ساخت بلیت بارگذاری ممکن نشد.');
      setCredentialUploadState('uploading');
      setCredentialMessage('در حال بارگذاری و بررسی ساختار فایل…');
      const uploadResponse = await fetch(ticketResult.data.uploadUrl, {
        method: 'PUT',
        headers: { 'Content-Type': file.type, Accept: 'application/json' },
        body: bytes,
      });
      const uploadResult = await uploadResponse.json() as ApiSuccess<{ fileId: string; scanStatus: 'clean' }> | { error?: { message?: string } };
      if (!uploadResponse.ok || !('data' in uploadResult)) throw new Error('error' in uploadResult ? uploadResult.error?.message : 'بارگذاری مدرک ممکن نشد.');
      setCredentialUploadState('saving');
      setCredentialMessage('در حال ارسال مدرک به صف بررسی…');
      const editingCredential = credentialEditingId ? credentials.find((item) => item.id === credentialEditingId) : undefined;
      const credentialResponse = await fetch(editingCredential ? `/api/v1/me/credentials/${encodeURIComponent(editingCredential.id)}` : '/api/v1/me/credentials', {
        method: editingCredential ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
          ...credentialDraft,
          label: credentialDraft.label.trim(),
          licenseNumber: credentialDraft.licenseNumber.trim() || undefined,
          expiresOn: credentialDraft.expiresOn || undefined,
          evidenceFileId: uploadResult.data.fileId,
          ...(editingCredential ? { expectedUpdatedAt: editingCredential.updatedAt } : {}),
        }),
      });
      const credentialResult = await credentialResponse.json() as ApiSuccess<CandidateCredentialWorkspace> | { error?: { message?: string } };
      if (!credentialResponse.ok || !('data' in credentialResult)) throw new Error('error' in credentialResult ? credentialResult.error?.message : 'ثبت مدرک ممکن نشد.');
      setCredentials(credentialResult.data.credentials);
      setCredentialDraft({ type: 'professional_license', label: '', licenseNumber: '', expiresOn: '' });
      setCredentialEditingId(null);
      setCredentialMessage(editingCredential ? 'نسخه اصلاح‌شده مدرک دوباره وارد صف بررسی شد.' : 'مدرک به‌صورت خصوصی ثبت و وارد صف بررسی شد.');
    } catch (error) {
      setCredentialMessage(error instanceof Error && error.message ? error.message : 'ثبت مدرک ممکن نشد.');
    } finally {
      setCredentialUploadState('idle');
      event.target.value = '';
    }
  }

  async function downloadCandidateFile(resourceType: 'owned_resume' | 'credential_evidence', resourceId: string) {
    const setMessage = resourceType === 'owned_resume' ? setResumeMessage : setCredentialMessage;
    setMessage('در حال ساخت بلیت یک‌بارمصرف دریافت…');
    try {
      await downloadPrivateResource({ resourceType, resourceId });
      setMessage('دریافت فایل آغاز شد و دسترسی آن ثبت می‌شود.');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'دریافت فایل ممکن نشد.');
    }
  }

  function beginCredentialCorrection(credential: CandidateCredentialView) {
    setCredentialEditingId(credential.id);
    setCredentialDraft({
      type: credential.type,
      label: credential.label,
      licenseNumber: credential.licenseNumber ?? '',
      expiresOn: credential.expiresOn ?? '',
    });
    setCredentialMessage('اطلاعات را اصلاح و فایل تازه را انتخاب کنید تا دوباره بررسی شود.');
  }

  async function saveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!occupation || !city) {
      setProfileMessage('حرفه و شهر را کامل کنید.');
      return;
    }
    if (!isOperational) {
      onAccountChange({ ...account, displayName: displayName.trim() || undefined, occupation, city });
      setProfileMessage('تغییرات نمایشی پروفایل ثبت شد.');
      return;
    }
    setProfileMessage('در حال ذخیره پروفایل…');
    try {
      const body: UpdateCandidateProfileBody = {
        displayName: displayName.trim() || undefined,
        occupationId: occupation,
        preferredCityIds: [city],
        preferredEmploymentTypes: [employmentValues[employmentType] ?? 'full_time'],
        preferredShifts: [shiftValues[shift] ?? 'rotating'],
        expectedCompensation: { basis: 'negotiable', displayText: expectedSalary.trim() || 'توافقی' },
      };
      const response = await fetch('/api/v1/me/candidate-profile', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify(body),
      });
      const result = await response.json() as ApiSuccess<CandidateProfileBundle> | { error?: { message?: string } };
      if (!response.ok || !('data' in result)) throw new Error('error' in result ? result.error?.message : undefined);
      setOperationalProfile(result.data);
      onAccountChange({ ...account, displayName: displayName.trim() || undefined, occupation, city });
      setProfileMessage('پروفایل پایدار شما ذخیره شد.');
    } catch (error) {
      setProfileMessage(error instanceof Error && error.message ? error.message : 'ذخیره پروفایل ممکن نشد. دوباره تلاش کنید.');
    }
  }

  async function updateOperationalApplication(applicationId: string, action: UpdateCandidateApplicationBody['action']) {
    setProfileMessage('در حال ثبت تغییر…');
    try {
      const response = await fetch(`/api/v1/me/applications/${encodeURIComponent(applicationId)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ action } satisfies UpdateCandidateApplicationBody),
      });
      const result = await response.json() as ApiSuccess<ApplicationWorkflowItem> | { error?: { message?: string } };
      if (!response.ok || !('data' in result)) throw new Error('error' in result ? result.error?.message : undefined);
      setOperationalItems((current) => current.map((item) => item.application.id === applicationId ? result.data : item));
      setProfileMessage('وضعیت درخواست با موفقیت ثبت شد.');
    } catch (error) {
      setProfileMessage(error instanceof Error && error.message ? error.message : 'ثبت تغییر ممکن نشد. دوباره تلاش کنید.');
    }
  }

  return (
    <main className="candidate-dashboard">
      <a className="skip-link" href="#candidate-dashboard-content">پرش به محتوای داشبورد</a>
      <header className="dashboard-topbar">
        <button className="brand dashboard-brand" type="button" onClick={onBrowseJobs} aria-label="بازگشت به صفحه فرصت‌ها">
          <span className="brand-mark" aria-hidden="true">+</span><span>کاریابی سلامت</span>
        </button>
        <div className="dashboard-topbar-note"><span className="demo-chip">{isOperational ? 'حساب عملیاتی' : 'نسخه آزمایشی'}</span><small>{isOperational ? 'درخواست‌ها از مسیر محافظت‌شده خوانده می‌شوند' : 'اطلاعات دائمی ذخیره نمی‌شوند'}</small></div>
        <div className="dashboard-top-actions">
          <button className="dashboard-icon-button" type="button" aria-label="بازکردن مرکز اعلان" onClick={() => setNotificationsOpen(true)}><UiIcon name="bell" size={21} /><b aria-hidden="true" /></button>
          <button className="dashboard-role-button" type="button" aria-label="تغییر به نقش کارفرما" onClick={onSwitchRole}><UiIcon name="swap" size={18} /><span>تغییر نقش</span></button>
          <button className="secondary-button dashboard-jobs-button" type="button" onClick={onBrowseJobs}><UiIcon name="magnifying-glass" size={18} />مشاهده فرصت‌ها</button>
        </div>
      </header>

      <div className="dashboard-shell">
        <aside className="dashboard-sidebar">
          <div className="candidate-mini-profile">
            <span className="candidate-avatar">{initials(account.displayName)}</span>
            <div><strong>{account.displayName || 'کارجوی سلامت'}</strong><small>{account.occupation || 'حرفه انتخاب‌نشده'} · {account.city || 'شهر انتخاب‌نشده'}</small></div>
          </div>
          <DashboardNav activeTab={activeTab} onTabChange={onTabChange} />
          <div className="sidebar-support"><span aria-hidden="true"><UiIcon name="help-circle" size={19} /></span><div><strong>به راهنمایی نیاز دارید؟</strong><small>پشتیبانی در نسخه اصلی فعال می‌شود.</small></div></div>
          <button className="dashboard-signout" type="button" onClick={onSignOut}><UiIcon name="sign-out" size={18} />{isOperational ? 'خروج از حساب' : 'خروج از حساب آزمایشی'}</button>
        </aside>

        <section id="candidate-dashboard-content" className="dashboard-content" tabIndex={-1}>
          {activeTab === 'home' && (
            <div className="dashboard-view" aria-labelledby="dashboard-home-title">
              <div className="dashboard-page-head"><div><p>صبح بخیر، {firstName}</p><h1 id="dashboard-home-title">فرصت بعدی‌تان را آماده‌تر دنبال کنید</h1></div><button className="primary-button" type="button" onClick={onBrowseJobs}>جست‌وجوی فرصت</button></div>

              <section className="candidate-overview-card">
                <div className="profile-meter" style={{ '--profile-percent': `${profilePercent}%` } as React.CSSProperties}><span>{profilePercent.toLocaleString('fa-IR')}٪</span></div>
                <div><span className="overview-label">آمادگی پروفایل</span><h2>{hasResume ? 'پروفایل شما آماده‌تر شد' : 'با افزودن رزومه، سریع‌تر اقدام کنید'}</h2><p>{isOperational && profileState === 'loading' ? 'در حال دریافت اطلاعات پایدار پروفایل…' : 'اطلاعات پایه، رزومه و سابقه کاری شانس دیده‌شدن درخواست را بیشتر می‌کند.'}</p></div>
                <button className="secondary-button on-blue" type="button" onClick={() => onTabChange(hasResume ? 'profile' : 'resume')}>{hasResume ? 'تکمیل پروفایل' : 'افزودن رزومه'}</button>
              </section>

              <div className="dashboard-stat-grid" aria-label="خلاصه وضعیت">
                <article><span className="stat-glyph blue"><UiIcon name="clipboard-check" size={23} /></span><div><strong>{(isOperational ? operationalItems.length : sampleApplications.length + (appliedJob ? 1 : 0)).toLocaleString('fa-IR')}</strong><small>درخواست فعال</small></div></article>
                <article><span className="stat-glyph green"><UiIcon name="calendar" size={23} /></span><div><strong>{(isOperational ? operationalItems.filter((item) => ['interview_proposed', 'interview_scheduled'].includes(item.application.status)).length : 1).toLocaleString('fa-IR')}</strong><small>پیشنهاد مصاحبه</small></div></article>
                <article><span className="stat-glyph violet"><UiIcon name="bookmark" size={23} /></span><div><strong>۴</strong><small>فرصت ذخیره‌شده</small></div></article>
              </div>

              <div className="dashboard-two-column">
                <section className="dashboard-panel application-summary">
                  <div className="dashboard-panel-head"><div><h2>آخرین درخواست‌ها</h2><p>وضعیت هر درخواست را همین‌جا ببینید.</p></div><button type="button" onClick={() => onTabChange('applications')}>مشاهده همه</button></div>
                  {applications.slice(0, 3).map((application) => (
                    <article className="compact-application" key={application.id}>
                      <span className={`application-logo ${application.status}`}><UiIcon name="briefcase" size={20} /></span>
                      <div><strong>{application.title}</strong><small>{application.employer} · {application.city}</small></div>
                      <span className={`status-pill ${application.status}`}>{application.statusLabel}</span>
                    </article>
                  ))}
                </section>

                <section className="dashboard-panel next-actions">
                  <div className="dashboard-panel-head"><div><h2>کارهای پیشنهادی</h2><p>سه قدم کوتاه برای تکمیل حساب.</p></div></div>
                  <button type="button" onClick={() => onTabChange('resume')}><span className={hasResume ? 'done' : ''}>{hasResume ? '✓' : '۱'}</span><div><strong>{hasResume ? 'رزومه افزوده شد' : 'رزومه PDF را اضافه کنید'}</strong><small>{resumeName ?? (isOperational ? 'بارگذاری امن در مرحله بعد' : 'حداکثر ۵ مگابایت')}</small></div><b aria-hidden="true">←</b></button>
                  <button type="button" onClick={() => onTabChange('profile')}><span>۲</span><div><strong>سوابق کاری را کامل کنید</strong><small>سابقه، مهارت و مجوزها</small></div><b aria-hidden="true">←</b></button>
                  <button type="button" onClick={onBrowseJobs}><span>۳</span><div><strong>هشدار شغلی بسازید</strong><small>برای {account.occupation || 'حرفه شما'} در {account.city || 'شهر شما'}</small></div><b aria-hidden="true">←</b></button>
                </section>
              </div>
            </div>
          )}

          {activeTab === 'applications' && (
            <div className="dashboard-view" aria-labelledby="applications-title">
              <div className="dashboard-page-head"><div><p>پیگیری مرحله‌به‌مرحله</p><h1 id="applications-title">درخواست‌های من</h1></div><button className="primary-button" type="button" onClick={onBrowseJobs}>فرصت‌های جدید</button></div>
              <div className="dashboard-demo-info"><span>i</span><p><strong>{isOperational ? operationalState === 'loading' ? 'در حال دریافت درخواست‌ها…' : operationalState === 'error' ? 'دریافت درخواست‌ها ممکن نشد.' : 'اطلاعات حساب شما نمایش داده می‌شود.' : 'این اطلاعات نمونه‌اند.'}</strong> {isOperational ? 'هر تغییر وضعیت از مسیر محافظت‌شده و همراه تاریخچه خوانده می‌شود.' : 'در نسخه اصلی، هر تغییر وضعیت از طرف مرکز در همین صفحه و مرکز اعلان نمایش داده می‌شود.'}</p></div>
              <div className="application-filters" aria-label="فیلتر درخواست‌ها">
                <button className={applicationFilter === 'all' ? 'active' : ''} type="button" aria-pressed={applicationFilter === 'all'} onClick={() => setApplicationFilter('all')}>همه</button>
                <button className={applicationFilter === 'active' ? 'active' : ''} type="button" aria-pressed={applicationFilter === 'active'} onClick={() => setApplicationFilter('active')}>در جریان</button>
                <button className={applicationFilter === 'interview' ? 'active' : ''} type="button" aria-pressed={applicationFilter === 'interview'} onClick={() => setApplicationFilter('interview')}>مصاحبه</button>
              </div>
              <div className="application-list-full">
                {applications.map((application) => (
                  <article className="application-card-full" key={application.id}>
                    <div className="application-card-title"><span className={`application-logo ${application.status}`}><UiIcon name="briefcase" size={20} /></span><div><h2>{application.title}</h2><p>{application.employer} · {application.city}</p></div><span className={`status-pill ${application.status}`}>{application.statusLabel}</span></div>
                    <div className="application-progress" aria-label={`وضعیت درخواست: ${application.statusLabel}`}>
                      <span className="complete"><b>✓</b><small>ارسال‌شده</small></span>
                      <i className="complete" />
                      <span className={application.status !== 'sent' ? 'complete' : ''}><b>{application.status !== 'sent' ? '✓' : '۲'}</b><small>دیده‌شده</small></span>
                      <i className={['review', 'interview'].includes(application.status) ? 'complete' : ''} />
                      <span className={['review', 'interview'].includes(application.status) ? 'complete' : ''}><b>{['review', 'interview'].includes(application.status) ? '✓' : '۳'}</b><small>بررسی</small></span>
                      <i className={application.status === 'interview' ? 'complete' : ''} />
                      <span className={application.status === 'interview' ? 'complete' : ''}><b>{application.status === 'interview' ? '✓' : '۴'}</b><small>مصاحبه</small></span>
                    </div>
                    <div className="application-card-footer"><div><small>{application.date}</small><p>{application.nextStep}</p></div><div className="application-operational-actions"><button type="button" className="engagement-open-button" onClick={() => setEngagementTarget({ id: application.id, tab: application.rawStatus === 'interview_proposed' ? 'interview' : 'messages' })}>پیام و جزئیات</button>{isOperational && application.rawStatus === 'selected' && application.hiringConfirmation === 'pending_candidate' && <><button type="button" onClick={() => void updateOperationalApplication(application.id, 'confirm_hire')}>تأیید استخدام</button><button type="button" onClick={() => void updateOperationalApplication(application.id, 'decline_hire')}>رد نتیجه</button></>}{isOperational && !['selected', 'rejected', 'withdrawn'].includes(application.rawStatus) && <button type="button" onClick={() => void updateOperationalApplication(application.id, 'withdraw')}>انصراف</button>}</div></div>
                  </article>
                ))}
                {applications.length === 0 && <div className="dashboard-empty"><span>در</span><h2>درخواستی در این فیلتر نیست</h2><p>فیلتر دیگری را انتخاب کنید.</p></div>}
              </div>
              {profileMessage && <p className="inline-demo-message" role="status">{profileMessage}</p>}
            </div>
          )}

          {activeTab === 'resume' && (
            <div className="dashboard-view" aria-labelledby="resume-title">
              <div className="dashboard-page-head"><div><p>رزومه اصلی</p><h1 id="resume-title">رزومه و سوابق</h1></div></div>
              <div className="resume-dashboard-grid">
                <section className="dashboard-panel resume-upload-panel">
                  <div className="dashboard-panel-head"><div><h2>فایل رزومه</h2><p>یک فایل PDF اصلی برای درخواست‌ها.</p></div><div className="private-file-head-actions"><span className="status-pill sent">{resumeStatusLabel}</span>{isOperational && operationalResume && <button type="button" onClick={() => void downloadCandidateFile('owned_resume', operationalResume.version.id)}>دریافت امن</button>}</div></div>
                  <label className={`resume-dropzone ${hasResume ? 'has-file' : ''}`} aria-disabled={resumeUploading}>
                    <input type="file" accept="application/pdf,.pdf" onChange={(event) => void chooseResume(event)} disabled={resumeUploading} />
                    <span>{hasResume ? '✓' : 'PDF'}</span>
                    <strong>{resumeName ?? (isOperational ? 'هنوز رزومه اصلی ثبت نشده است' : 'فایل رزومه را انتخاب کنید')}</strong>
                    <small>{isOperational ? operationalResume ? `نسخه ثابت از ${new Date(operationalResume.version.createdAt).toLocaleDateString('fa-IR')}` : 'PDF تا ۵ مگابایت؛ خصوصی و یک‌بارمصرف' : resumeFile ? `${(resumeFile.size / 1024).toLocaleString('fa-IR', { maximumFractionDigits: 0 })} کیلوبایت · فقط در این نشست` : 'PDF تا حجم ۵ مگابایت'}</small>
                    <b>{isOperational ? resumeUploadState === 'hashing' ? 'در حال آماده‌سازی…' : resumeUploadState === 'uploading' ? 'در حال بارگذاری…' : resumeUploadState === 'saving' ? 'در حال ثبت نسخه…' : operationalResume ? 'جایگزینی امن فایل' : 'بارگذاری امن رزومه' : resumeFile ? 'جایگزینی فایل' : 'انتخاب فایل'}</b>
                  </label>
                  {resumeMessage && <p className="inline-demo-message" role="status">{resumeMessage}</p>}
                  {resumeError && <p className="auth-error" role="alert">{resumeError}</p>}
                  <p className="resume-security-note"><span>◉</span>{isOperational ? 'فایل در فضای خصوصی نگهداری می‌شود؛ اثر انگشت و ساختار PDF کنترل می‌شود و فقط نسخه تأییدشده برای درخواست استفاده می‌شود.' : 'در نسخه اصلی، فایل با لینک زمان‌دار و دسترسی کنترل‌شده نگهداری می‌شود. فایل انتخابی این نمونه بارگذاری نمی‌شود.'}</p>
                </section>
                <section className="dashboard-panel structured-resume">
                  <div className="dashboard-panel-head"><div><h2>رزومه ساختاریافته</h2><p>اطلاعات قابل جست‌وجو برای درخواست‌ها.</p></div><button type="button" onClick={() => onTabChange('profile')}>ویرایش</button></div>
                  <dl><div><dt>حرفه</dt><dd>{account.occupation || 'تکمیل نشده'}</dd></div><div><dt>شهر مطلوب</dt><dd>{account.city || 'تکمیل نشده'}</dd></div><div><dt>نوع همکاری</dt><dd>{employmentType}</dd></div><div><dt>شیفت مطلوب</dt><dd>{shift}</dd></div><div><dt>حقوق مورد انتظار</dt><dd>{expectedSalary}</dd></div><div><dt>آمادگی شروع</dt><dd>از دو هفته آینده</dd></div></dl>
                </section>
              </div>
              <section className="dashboard-panel resume-version-note"><span className="stat-glyph blue"><UiIcon name="file-text" size={23} /></span><div><h2>نسخه رزومه هر درخواست ثابت می‌ماند</h2><p>در محصول اصلی، هنگام ارسال درخواست یک نسخه از پروفایل و رزومه همان لحظه نگهداری می‌شود؛ ویرایش‌های بعدی درخواست قبلی را تغییر نمی‌دهد.</p></div></section>
            </div>
          )}

          {activeTab === 'profile' && (
            <div className="dashboard-view" aria-labelledby="profile-title">
              <div className="dashboard-page-head"><div><p>اطلاعات حرفه‌ای</p><h1 id="profile-title">پروفایل من</h1></div></div>
              <form className="dashboard-profile-form" onSubmit={saveProfile}>
                <section className="dashboard-panel">
                  <div className="dashboard-panel-head"><div><h2>اطلاعات پایه</h2><p>اطلاعاتی که همراه درخواست برای مرکز ارسال می‌شود.</p></div></div>
                  <div className="profile-fields-grid">
                    <label><span>نام نمایشی <small>اختیاری</small></span><input value={displayName} onChange={(event) => setDisplayName(event.target.value)} placeholder="نام و نام خانوادگی" /></label>
                    <label><span>حرفه</span><select value={occupation} onChange={(event) => setOccupation(event.target.value)}><option value="">انتخاب حرفه</option>{occupation && !['پرستاری', 'پزشکی', 'پیراپزشکی', 'علوم آزمایشگاهی', 'داروسازی', 'دندان‌پزشکی'].includes(occupation) && <option value={occupation}>{occupation}</option>}<option>پرستاری</option><option>پزشکی</option><option>پیراپزشکی</option><option>علوم آزمایشگاهی</option><option>داروسازی</option><option>دندان‌پزشکی</option></select></label>
                    <IranLocationFields city={city} onCityChange={setCity} cityLabel="شهر مطلوب" required />
                    <label><span>نوع همکاری مطلوب</span><select value={employmentType} onChange={(event) => setEmploymentType(event.target.value)}><option>تمام‌وقت</option><option>پاره‌وقت</option><option>شیفتی</option><option>درصدی</option></select></label>
                    <label><span>شیفت مطلوب</span><select value={shift} onChange={(event) => setShift(event.target.value)}><option>شیفت چرخشی</option><option>صبح</option><option>عصر</option><option>شب</option><option>شناور</option></select></label>
                    <label><span>حقوق مورد انتظار</span><input value={expectedSalary} onChange={(event) => setExpectedSalary(event.target.value)} /></label>
                  </div>
                </section>
                <section className="dashboard-panel credential-panel">
                  <div className="dashboard-panel-head"><div><h2>مدارک و مجوزهای حرفه‌ای</h2><p>فایل‌ها خصوصی‌اند و فقط با بلیت یک‌بارمصرف دیده می‌شوند.</p></div><span className="status-pill sent">{credentials.length.toLocaleString('fa-IR')} مدرک</span></div>
                  <div className="credential-form-grid">
                    <label><span>نوع مدرک</span><select value={credentialDraft.type} onChange={(event) => setCredentialDraft((current) => ({ ...current, type: event.target.value as ReviewableCredentialType }))}><option value="professional_license">مجوز حرفه‌ای</option><option value="degree">مدرک تحصیلی</option><option value="plan_completion">پایان طرح</option><option value="other">سایر</option></select></label>
                    <label><span>عنوان مدرک</span><input value={credentialDraft.label} onChange={(event) => setCredentialDraft((current) => ({ ...current, label: event.target.value }))} placeholder="مثلاً کارت نظام پرستاری" /></label>
                    <label><span>شماره مجوز <small>اختیاری</small></span><input value={credentialDraft.licenseNumber} onChange={(event) => setCredentialDraft((current) => ({ ...current, licenseNumber: event.target.value }))} /></label>
                    <label><span>تاریخ اعتبار <small>اختیاری</small></span><input type="date" value={credentialDraft.expiresOn} onChange={(event) => setCredentialDraft((current) => ({ ...current, expiresOn: event.target.value }))} /></label>
                    <label className="credential-file-picker" aria-disabled={credentialUploadState !== 'idle'}><input type="file" accept="application/pdf,image/jpeg,image/png,.pdf,.jpg,.jpeg,.png" onChange={(event) => void chooseCredentialEvidence(event)} disabled={credentialUploadState !== 'idle'} /><span>+</span><strong>{credentialUploadState === 'hashing' ? 'در حال آماده‌سازی…' : credentialUploadState === 'uploading' ? 'در حال بارگذاری…' : credentialUploadState === 'saving' ? 'در حال ثبت…' : credentialEditingId ? 'انتخاب فایل تازه و ارسال اصلاح' : 'انتخاب و ثبت فایل مدرک'}</strong><small>{credentialEditingId ? 'سابقه بررسی قبلی حفظ می‌شود.' : 'PDF، JPEG یا PNG تا ۸ مگابایت'}</small></label>
                  </div>
                  {credentialMessage && <p className="inline-demo-message" role="status">{credentialMessage}</p>}
                  <div className="credential-list">{credentialState === 'loading' && <div className="dashboard-empty"><p>در حال دریافت مدارک…</p></div>}{credentialState === 'error' && <div className="dashboard-empty"><p>دریافت مدارک ممکن نشد.</p></div>}{credentials.map((credential) => <article key={credential.id}><span>مد</span><div><strong>{credential.label}</strong><small>{credential.evidenceFilename} · {credential.reviewStatus === 'verified' ? 'مدارک بررسی‌شده' : credential.reviewStatus === 'needs_correction' ? 'نیازمند اصلاح' : credential.reviewStatus === 'rejected' ? 'ردشده' : 'در انتظار بررسی'}</small>{credential.reviewReason && <p>{credential.reviewReason}</p>}</div>{isOperational && <div className="credential-item-actions"><button type="button" onClick={() => void downloadCandidateFile('credential_evidence', credential.id)}>دریافت فایل</button>{['needs_correction', 'rejected'].includes(credential.reviewStatus) && <button type="button" onClick={() => beginCredentialCorrection(credential)}>اصلاح مدرک</button>}</div>}</article>)}</div>
                </section>
                <div className="profile-privacy-note"><span>◉</span><p><strong>کنترل حریم خصوصی</strong> عکس، سن، جنسیت و وضعیت تأهل در نسخه اصلی اختیاری هستند. پیش از فعال‌سازی فیلترهای فردی، سیاست حریم خصوصی به‌طور شفاف نمایش داده می‌شود.</p></div>
                <div className="profile-save-row"><button className="primary-button" type="submit">{isOperational ? 'ذخیره پروفایل' : 'ذخیره تغییرات نمایشی'}</button>{profileMessage && <p role="status">{profileMessage}</p>}</div>
              </form>
            </div>
          )}
        </section>
      </div>

      <div className="dashboard-mobile-nav"><DashboardNav activeTab={activeTab} onTabChange={onTabChange} /></div>
      {engagementTarget && <Suspense fallback={<div className="engagement-overlay"><div className="engagement-state" role="status">در حال آماده‌سازی ارتباطات…</div></div>}><ApplicationEngagement key={engagementTarget.id} applicationId={engagementTarget.id} role="candidate" mode={isOperational ? 'operational' : 'demo'} initialTab={engagementTarget.tab} onClose={() => setEngagementTarget(null)} onChange={() => setEngagementRefresh((value) => value + 1)} /></Suspense>}
      {notificationsOpen && <Suspense fallback={<div className="engagement-overlay"><div className="engagement-state" role="status">در حال آماده‌سازی اعلان‌ها…</div></div>}><InAppNotifications mode={isOperational ? 'operational' : 'demo'} onClose={() => setNotificationsOpen(false)} onOpenApplication={(applicationId) => { setNotificationsOpen(false); setEngagementTarget({ id: applicationId, tab: 'messages' }); }} /></Suspense>}
    </main>
  );
}
