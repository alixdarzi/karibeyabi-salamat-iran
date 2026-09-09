'use client';

import { FormEvent, lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { DemoAccount } from './auth-onboarding';
import JobWizard, { JobWizardMode, JobWizardSubmission } from './job-wizard';
import { recordProductEvent, type ApplicantStage } from '../lib/application/analytics';
import type { ApiSuccess, UpdateEmployerApplicationBody } from '../lib/contracts/api-v1';
import type { ApplicationWorkflowItem } from '../lib/contracts/providers';
import type {
  CreateEmployerBranchBody,
  CreateEmployerJobBody,
  CreateEmployerOrganizationBody,
  EmployerJobView,
  EmployerOrganizationType,
  EmployerWorkspace,
} from '../lib/contracts/employer-workspace';
import { downloadPrivateResource } from './private-download';
import { IranLocationFields } from './iran-location-fields';
import { findIranCityByName } from '../lib/reference/iran-locations';
import UiIcon, { type UiIconName } from './ui-icon';

const ApplicationEngagement = lazy(() => import('./application-engagement'));
const InAppNotifications = lazy(() => import('./in-app-notifications'));

export type EmployerDashboardTab = 'home' | 'jobs' | 'candidates' | 'interviews' | 'organization';

type JobStatus = 'active' | 'pending' | 'draft' | 'paused' | 'closed';
type CandidateStatus = 'new' | 'review' | 'interview' | 'scheduled' | 'selected' | 'rejected';

const analyticsApplicantStages: Record<CandidateStatus, ApplicantStage> = {
  new: 'new',
  review: 'under_review',
  interview: 'interview_proposed',
  scheduled: 'interview_scheduled',
  selected: 'selected',
  rejected: 'rejected',
};

type EmployerJob = {
  id: string;
  title: string;
  branch: string;
  city: string;
  district: string;
  showApproximateLocation: boolean;
  status: JobStatus;
  statusLabel: string;
  applicants: number;
  views: number;
  published: string;
  updatedAt: string;
};

type Applicant = {
  id: string;
  name: string;
  initials: string;
  profession: string;
  city: string;
  experience: string;
  appliedAt: string;
  status: CandidateStatus;
  statusLabel: string;
  jobId: string;
  verified: boolean;
};

const workflowCandidateStatus: Record<ApplicationWorkflowItem['application']['status'], Pick<Applicant, 'status' | 'statusLabel'>> = {
  submitted: { status: 'new', statusLabel: 'جدید' },
  viewed: { status: 'new', statusLabel: 'دیده‌شده' },
  under_review: { status: 'review', statusLabel: 'در حال بررسی' },
  interview_proposed: { status: 'interview', statusLabel: 'پیشنهاد مصاحبه' },
  interview_scheduled: { status: 'scheduled', statusLabel: 'مصاحبه تنظیم‌شده' },
  selected: { status: 'selected', statusLabel: 'انتخاب‌شده' },
  rejected: { status: 'rejected', statusLabel: 'ردشده' },
  withdrawn: { status: 'rejected', statusLabel: 'انصراف‌داده' },
};

function mapWorkflowApplicant(item: ApplicationWorkflowItem): Applicant {
  const name = item.application.profileSnapshot.displayName?.trim() || 'کارجوی بدون نام';
  return {
    id: item.application.id,
    name,
    initials: name.split(/\s+/).slice(0, 2).map((part) => part[0]).join(''),
    profession: item.application.profileSnapshot.occupationId,
    city: item.job.cityName,
    experience: `${item.application.profileSnapshot.workExperience.length.toLocaleString('fa-IR')} سابقه ثبت‌شده`,
    appliedAt: new Date(item.application.submittedAt).toLocaleDateString('fa-IR'),
    jobId: item.job.id,
    verified: false,
    ...workflowCandidateStatus[item.application.status],
  };
}

interface EmployerDashboardProps {
  account: DemoAccount;
  activeTab: EmployerDashboardTab;
  onTabChange: (tab: EmployerDashboardTab) => void;
  onAccountChange: (account: DemoAccount) => void;
  onBrowseJobs: () => void;
  onSwitchRole: () => void;
  onSignOut: () => void;
}

const initialJobs: EmployerJob[] = [
  { id: 'icu', title: 'پرستار بخش ICU', branch: 'شعبه مرکزی', city: 'تهران', district: 'تهرانپارس', showApproximateLocation: true, status: 'active', statusLabel: 'فعال و تأییدشده', applicants: 18, views: 246, published: '۸ روز پیش', updatedAt: '2026-08-20T12:00:00.000Z' },
  { id: 'lab', title: 'کارشناس علوم آزمایشگاهی', branch: 'شعبه ونک', city: 'تهران', district: 'ونک', showApproximateLocation: true, status: 'pending', statusLabel: 'در انتظار بررسی', applicants: 6, views: 74, published: 'امروز', updatedAt: '2026-08-28T09:00:00.000Z' },
  { id: 'gp', title: 'پزشک عمومی شیفت عصر', branch: 'شعبه مرکزی', city: 'تهران', district: '', showApproximateLocation: false, status: 'draft', statusLabel: 'پیش‌نویس', applicants: 0, views: 0, published: 'ویرایش دیروز', updatedAt: '2026-08-27T09:00:00.000Z' },
];

function mapWorkspaceJob(job: EmployerJobView): EmployerJob {
  const status: JobStatus = job.status === 'active_verified'
    ? 'active'
    : job.status === 'published_pending_review'
      ? 'pending'
      : job.status === 'draft'
        ? 'draft'
        : job.status === 'paused'
          ? 'paused'
          : 'closed';
  return {
    id: job.id,
    title: job.title,
    branch: job.branchName,
    city: job.cityName,
    district: job.district,
    showApproximateLocation: job.showApproximateLocation,
    status,
    statusLabel: job.statusLabel,
    applicants: job.applicantCount,
    views: 0,
    published: 'ذخیره پایدار',
    updatedAt: job.updatedAt,
  };
}

const initialApplicants: Applicant[] = [
  { id: 'sara', name: 'سارا محمدی', initials: 'سم', profession: 'پرستار مراقبت‌های ویژه', city: 'تهران', experience: '۵ سال سابقه', appliedAt: '۱۲ دقیقه پیش', status: 'new', statusLabel: 'جدید', jobId: 'icu', verified: true },
  { id: 'amir', name: 'امیر رضایی', initials: 'ار', profession: 'پرستار', city: 'کرج', experience: '۳ سال سابقه', appliedAt: '۱ ساعت پیش', status: 'review', statusLabel: 'در حال بررسی', jobId: 'icu', verified: true },
  { id: 'maryam', name: 'مریم احمدی', initials: 'ما', profession: 'پرستار ICU', city: 'تهران', experience: '۷ سال سابقه', appliedAt: 'دیروز', status: 'interview', statusLabel: 'پیشنهاد مصاحبه', jobId: 'icu', verified: false },
  { id: 'hossein', name: 'حسین رستگار', initials: 'حر', profession: 'کارشناس علوم آزمایشگاهی', city: 'تهران', experience: '۴ سال سابقه', appliedAt: '۲ روز پیش', status: 'scheduled', statusLabel: 'مصاحبه تنظیم‌شده', jobId: 'lab', verified: true },
  { id: 'neda', name: 'ندا کریمی', initials: 'نک', profession: 'کارشناس آزمایشگاه', city: 'شهریار', experience: '۲ سال سابقه', appliedAt: '۳ روز پیش', status: 'selected', statusLabel: 'انتخاب‌شده', jobId: 'lab', verified: true },
];

const navItems: Array<{ id: EmployerDashboardTab; label: string; icon: UiIconName }> = [
  { id: 'home', label: 'خانه', icon: 'home' },
  { id: 'jobs', label: 'آگهی‌ها', icon: 'briefcase' },
  { id: 'candidates', label: 'متقاضیان', icon: 'users' },
  { id: 'interviews', label: 'مصاحبه‌ها', icon: 'calendar' },
  { id: 'organization', label: 'مرکز', icon: 'buildings' },
];

function EmployerNav({ activeTab, onTabChange }: Pick<EmployerDashboardProps, 'activeTab' | 'onTabChange'>) {
  return (
    <nav className="dashboard-nav employer-nav" aria-label="بخش‌های داشبورد کارفرما">
      {navItems.map((item) => (
        <button key={item.id} className={activeTab === item.id ? 'active' : ''} type="button" onClick={() => onTabChange(item.id)} aria-current={activeTab === item.id ? 'page' : undefined}>
          <span aria-hidden="true"><UiIcon name={item.icon} size={19} /></span>{item.label}
        </button>
      ))}
    </nav>
  );
}

function jobStatusClass(status: JobStatus) {
  return `employer-status ${status}`;
}

export default function EmployerDashboard({ account, activeTab, onTabChange, onAccountChange, onBrowseJobs, onSwitchRole, onSignOut }: EmployerDashboardProps) {
  const isOperational = account.mode === 'operational';
  const [jobs, setJobs] = useState(initialJobs);
  const [applicants, setApplicants] = useState<Applicant[]>(() => isOperational ? [] : initialApplicants);
  const [selectedJobId, setSelectedJobId] = useState('icu');
  const [candidateFilter, setCandidateFilter] = useState<'all' | CandidateStatus>('all');
  const [jobComposerOpen, setJobComposerOpen] = useState(false);
  const [organizationName, setOrganizationName] = useState(account.displayName || 'درمانگاه سپیدار');
  const [organizationCity, setOrganizationCity] = useState(account.city || 'تهران');
  const [organizationType, setOrganizationType] = useState<EmployerOrganizationType>('clinic');
  const [organizationIntroduction, setOrganizationIntroduction] = useState('');
  const [workspace, setWorkspace] = useState<EmployerWorkspace | null>(null);
  const [workspaceState, setWorkspaceState] = useState<'idle' | 'loading' | 'ready' | 'error'>(() => isOperational && account.organizationId ? 'loading' : 'idle');
  const [branchComposerOpen, setBranchComposerOpen] = useState(false);
  const [branchDraft, setBranchDraft] = useState({ publicName: '', cityName: account.city || 'تهران', district: '', addressPrivate: '' });
  const [notice, setNotice] = useState('');
  const [operationalState, setOperationalState] = useState<'idle' | 'loading' | 'ready' | 'error'>(() => isOperational ? 'loading' : 'idle');
  const [engagementTarget, setEngagementTarget] = useState<{ id: string; tab: 'messages' | 'interview' | 'notes' } | null>(null);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [engagementRefresh, setEngagementRefresh] = useState(0);

  useEffect(() => {
    if (!isOperational || !account.organizationId) return;
    const controller = new AbortController();
    fetch(`/api/v1/organizations/${encodeURIComponent(account.organizationId)}/workspace`, {
      signal: controller.signal,
      cache: 'no-store',
      headers: { Accept: 'application/json' },
    })
      .then(async (response) => {
        const result = await response.json() as ApiSuccess<EmployerWorkspace> | { error?: { message?: string } };
        if (!response.ok || !('data' in result)) throw new Error('error' in result ? result.error?.message : 'workspace unavailable');
        return result.data;
      })
      .then((data) => {
        setWorkspace(data);
        setJobs(data.jobs.map(mapWorkspaceJob));
        setOrganizationName(data.organization.publicName);
        setOrganizationCity(data.branches.find((branch) => branch.isPrimary)?.cityName ?? data.branches[0]?.cityName ?? 'تهران');
        setOrganizationType(data.organization.type);
        setOrganizationIntroduction(data.organization.introduction);
        setSelectedJobId((current) => data.jobs.some((job) => job.id === current) ? current : data.jobs[0]?.id ?? 'all');
        setWorkspaceState('ready');
      })
      .catch((error: unknown) => {
        if (!(error instanceof DOMException && error.name === 'AbortError')) setWorkspaceState('error');
      });
    return () => controller.abort();
  }, [account.organizationId, isOperational]);

  useEffect(() => {
    if (!isOperational || !account.organizationId || selectedJobId === 'all' || !['home', 'candidates', 'interviews'].includes(activeTab)) return;
    const controller = new AbortController();
    fetch(`/api/v1/organizations/${encodeURIComponent(account.organizationId)}/jobs/${encodeURIComponent(selectedJobId)}/applications`, {
      signal: controller.signal,
      cache: 'no-store',
    })
      .then((response) => response.ok ? response.json() as Promise<ApiSuccess<ApplicationWorkflowItem[]>> : Promise.reject(new Error('applicants unavailable')))
      .then((result) => { setApplicants(result.data.map(mapWorkflowApplicant)); setOperationalState('ready'); })
      .catch((error: unknown) => {
        if (!(error instanceof DOMException && error.name === 'AbortError')) setOperationalState('error');
      });
    return () => controller.abort();
  }, [account.organizationId, activeTab, engagementRefresh, isOperational, selectedJobId]);

  const selectedJob = jobs.find((job) => job.id === selectedJobId) ?? jobs[0];
  const visibleApplicants = useMemo(() => applicants.filter((applicant) => {
    const jobMatches = selectedJobId === 'all' || applicant.jobId === selectedJobId;
    const statusMatches = candidateFilter === 'all' || applicant.status === candidateFilter;
    return jobMatches && statusMatches;
  }), [applicants, candidateFilter, selectedJobId]);
  const activeJobs = jobs.filter((job) => job.status === 'active' || job.status === 'pending').length;
  const interviews = applicants.filter((applicant) => applicant.status === 'interview' || applicant.status === 'scheduled');
  const organizationInitials = organizationName.trim().split(/\s+/).slice(0, 2).map((part) => part[0]).join('') || 'مر';

  async function saveWizardJob(submission: JobWizardSubmission, mode: JobWizardMode) {
    if (isOperational) {
      if (!account.organizationId) {
        setNotice('ابتدا اطلاعات مرکز و شعبه اصلی را در بخش «مرکز» ثبت کنید.');
        onTabChange('organization');
        return;
      }
      setNotice(mode === 'review' ? 'در حال ارسال آگهی به صف بررسی…' : 'در حال ذخیره پیش‌نویس…');
      try {
        const body: CreateEmployerJobBody = { ...submission, mode };
        const response = await fetch(`/api/v1/organizations/${encodeURIComponent(account.organizationId)}/jobs`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify(body),
        });
        const result = await response.json() as ApiSuccess<EmployerJobView> | { error?: { message?: string } };
        if (!response.ok || !('data' in result)) throw new Error('error' in result ? result.error?.message : 'ذخیره آگهی ممکن نشد.');
        const created = mapWorkspaceJob(result.data);
        setJobs((current) => [created, ...current]);
        setWorkspace((current) => current ? {
          ...current,
          jobs: [result.data, ...current.jobs],
          quota: mode === 'review' ? {
            ...current.quota,
            usedActiveSlots: current.quota.usedActiveSlots + 1,
            availableActiveSlots: Math.max(0, current.quota.availableActiveSlots - 1),
          } : current.quota,
        } : current);
        setSelectedJobId(created.id);
        setJobComposerOpen(false);
        setNotice(mode === 'review' ? 'آگهی ذخیره و برای بررسی ارسال شد.' : 'پیش‌نویس آگهی به‌صورت پایدار ذخیره شد.');
      } catch (error) {
        setNotice(error instanceof Error ? error.message : 'ذخیره آگهی ممکن نشد.');
      }
      return;
    }
    const id = `draft-${Date.now()}`;
    const status: JobStatus = mode === 'review' ? 'pending' : 'draft';
    setJobs((current) => [{ id, title: submission.title, branch: submission.branch, city: submission.city, district: submission.district, showApproximateLocation: submission.showApproximateLocation, status, statusLabel: mode === 'review' ? 'در انتظار بررسی' : 'پیش‌نویس', applicants: 0, views: 0, published: 'همین حالا', updatedAt: new Date().toISOString() }, ...current]);
    setSelectedJobId(id);
    setJobComposerOpen(false);
    setNotice(mode === 'review' ? 'آگهی نمایشی برای صف بررسی آماده شد؛ هیچ داده واقعی ارسال نشده است.' : 'پیش‌نویس نمایشی آگهی ساخته شد؛ هنوز منتشر نشده است.');
  }

  async function changeApplicantStatus(id: string, status: CandidateStatus, statusLabel: string) {
    const applicant = applicants.find((item) => item.id === id);
    if (!applicant) return;
    if (isOperational) {
      if (!account.organizationId) {
        setNotice('عضویت فعال مرکز برای این حساب پیدا نشد.');
        return;
      }
      const statusMap: Record<CandidateStatus, UpdateEmployerApplicationBody['status']> = {
        new: 'viewed',
        review: 'under_review',
        interview: 'interview_proposed',
        scheduled: 'interview_scheduled',
        selected: 'selected',
        rejected: 'rejected',
      };
      setNotice('در حال ثبت مرحله جدید…');
      try {
        const response = await fetch(`/api/v1/organizations/${encodeURIComponent(account.organizationId)}/applications/${encodeURIComponent(id)}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify({ status: statusMap[status] } satisfies UpdateEmployerApplicationBody),
        });
        const result = await response.json() as ApiSuccess<ApplicationWorkflowItem> | { error?: { message?: string } };
        if (!response.ok || !('data' in result)) throw new Error('error' in result ? result.error?.message : undefined);
        setApplicants((current) => current.map((item) => item.id === id ? mapWorkflowApplicant(result.data) : item));
        setNotice(`مرحله متقاضی به «${statusLabel}» تغییر کرد.`);
      } catch (error) {
        setNotice(error instanceof Error && error.message ? error.message : 'ثبت مرحله جدید ممکن نشد.');
      }
      return;
    }
    if (status === 'review') recordProductEvent('applicant_viewed', { jobRef: applicant.jobId, stage: analyticsApplicantStages[applicant.status] });
    if (status === 'interview') recordProductEvent('interview_proposed', { jobRef: applicant.jobId });
    if (status === 'scheduled') recordProductEvent('interview_scheduled', { jobRef: applicant.jobId });
    setApplicants((current) => current.map((applicant) => applicant.id === id ? { ...applicant, status, statusLabel } : applicant));
    setNotice(`وضعیت نمونه متقاضی به «${statusLabel}» تغییر کرد.`);
  }

  async function downloadApplicantResume(applicationId: string) {
    if (!isOperational) {
      setNotice('رزومه این پیش‌نمایش ساختگی است و فایل واقعی ندارد.');
      return;
    }
    setNotice('در حال ساخت بلیت یک‌بارمصرف رزومه…');
    try {
      await downloadPrivateResource({ resourceType: 'application_resume', resourceId: applicationId });
      setNotice('دریافت رزومه آغاز شد؛ این دسترسی با شناسه حساب و درخواست ثبت می‌شود.');
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'دریافت رزومه ممکن نشد.');
    }
  }

  async function saveOrganization(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!organizationName.trim() || !organizationCity) {
      setNotice('نام مرکز و شهر را کامل کنید.');
      return;
    }
    const organizationCityReference = findIranCityByName(organizationCity);
    if (!organizationCityReference) {
      setNotice('استان و شهر معتبر را از فهرست کشوری انتخاب کنید.');
      return;
    }
    if (isOperational) {
      setNotice(account.organizationId ? 'در حال ذخیره اطلاعات مرکز…' : 'در حال ساخت مرکز و شعبه اصلی…');
      try {
        const url = account.organizationId
          ? `/api/v1/organizations/${encodeURIComponent(account.organizationId)}`
          : '/api/v1/organizations';
        const body = account.organizationId
          ? {
            publicName: organizationName.trim(),
            type: organizationType,
            introduction: organizationIntroduction,
            expectedUpdatedAt: workspace?.organization.updatedAt ?? '',
          }
          : {
            publicName: organizationName.trim(),
            type: organizationType,
            introduction: organizationIntroduction,
            primaryBranch: {
              publicName: 'شعبه مرکزی',
              cityId: organizationCityReference.id,
              cityName: organizationCity,
              district: branchDraft.district,
              addressPrivate: branchDraft.addressPrivate,
            },
          } satisfies CreateEmployerOrganizationBody;
        const response = await fetch(url, {
          method: account.organizationId ? 'PATCH' : 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify(body),
        });
        const result = await response.json() as ApiSuccess<EmployerWorkspace> | { error?: { message?: string } };
        if (!response.ok || !('data' in result)) throw new Error('error' in result ? result.error?.message : 'ذخیره مرکز ممکن نشد.');
        setWorkspace(result.data);
        setJobs(result.data.jobs.map(mapWorkspaceJob));
        onAccountChange({ ...account, organizationId: result.data.organization.id, displayName: result.data.organization.publicName, city: organizationCity });
        setNotice(account.organizationId ? 'تغییرات مرکز ذخیره شد.' : 'مرکز و شعبه اصلی ساخته شدند؛ اکنون می‌توانید آگهی ثبت کنید.');
      } catch (error) {
        setNotice(error instanceof Error ? error.message : 'ذخیره مرکز ممکن نشد.');
      }
      return;
    }
    onAccountChange({ ...account, displayName: organizationName.trim(), city: organizationCity });
    setNotice('تغییرات نمایشی مرکز ثبت شد.');
  }

  async function createBranch() {
    if (!branchDraft.publicName.trim()) {
      setNotice('نام شعبه را وارد کنید.');
      return;
    }
    const branchCityReference = findIranCityByName(branchDraft.cityName);
    if (!branchCityReference) {
      setNotice('استان و شهر شعبه را از فهرست کشوری انتخاب کنید.');
      return;
    }
    if (!isOperational || !account.organizationId) {
      setNotice('افزودن شعبه در حالت دمو فقط نمایشی است.');
      setBranchComposerOpen(false);
      return;
    }
    const body: CreateEmployerBranchBody = {
      publicName: branchDraft.publicName.trim(),
      cityId: branchCityReference.id,
      cityName: branchDraft.cityName,
      district: branchDraft.district.trim(),
      addressPrivate: branchDraft.addressPrivate.trim(),
    };
    setNotice('در حال ذخیره شعبه…');
    try {
      const response = await fetch(`/api/v1/organizations/${encodeURIComponent(account.organizationId)}/branches`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify(body),
      });
      const result = await response.json() as ApiSuccess<EmployerWorkspace['branches'][number]> | { error?: { message?: string } };
      if (!response.ok || !('data' in result)) throw new Error('error' in result ? result.error?.message : 'ذخیره شعبه ممکن نشد.');
      setWorkspace((current) => current ? { ...current, branches: [...current.branches, result.data] } : current);
      setBranchDraft({ publicName: '', cityName: organizationCity, district: '', addressPrivate: '' });
      setBranchComposerOpen(false);
      setNotice('شعبه جدید ذخیره شد.');
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'ذخیره شعبه ممکن نشد.');
    }
  }

  async function transitionJob(job: EmployerJob, action: 'publish' | 'pause' | 'close') {
    if (!isOperational || !account.organizationId) {
      setNotice('این اقدام در حالت دمو ذخیره نمی‌شود.');
      return;
    }
    setNotice('در حال ثبت تغییر آگهی…');
    try {
      const response = await fetch(`/api/v1/organizations/${encodeURIComponent(account.organizationId)}/jobs/${encodeURIComponent(job.id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ action, expectedUpdatedAt: job.updatedAt }),
      });
      const result = await response.json() as ApiSuccess<EmployerWorkspace> | { error?: { message?: string } };
      if (!response.ok || !('data' in result)) throw new Error('error' in result ? result.error?.message : 'تغییر آگهی ممکن نشد.');
      setWorkspace(result.data);
      setJobs(result.data.jobs.map(mapWorkspaceJob));
      setNotice(action === 'publish' ? 'آگهی برای بررسی ارسال شد.' : action === 'pause' ? 'آگهی متوقف شد.' : 'آگهی بسته شد.');
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'تغییر آگهی ممکن نشد.');
    }
  }

  function openJobComposer() {
    if (isOperational && !account.organizationId) {
      onTabChange('organization');
      setNotice('ابتدا مرکز و شعبه اصلی را ثبت کنید؛ سپس فرم آگهی فعال می‌شود.');
      return;
    }
    onTabChange('jobs');
    setJobComposerOpen(true);
  }

  return (
    <main className="candidate-dashboard employer-dashboard">
      <a className="skip-link" href="#employer-dashboard-content">پرش به محتوای داشبورد</a>
      <header className="dashboard-topbar">
        <button className="brand dashboard-brand" type="button" onClick={onBrowseJobs} aria-label="بازگشت به صفحه عمومی">
          <span className="brand-mark" aria-hidden="true">+</span><span>کاریابی سلامت</span>
        </button>
        <div className="dashboard-topbar-note"><span className="demo-chip">{isOperational ? 'حساب عملیاتی' : 'نسخه آزمایشی'}</span><small>{isOperational ? 'متقاضیان با کنترل عضویت مرکز خوانده می‌شوند' : 'داده‌ها و تغییرات دائمی نیستند'}</small></div>
        <div className="dashboard-top-actions">
          <button className="dashboard-icon-button" type="button" aria-label="بازکردن مرکز اعلان" onClick={() => setNotificationsOpen(true)}><UiIcon name="bell" size={21} /><b aria-hidden="true" /></button>
          <button className="dashboard-role-button" type="button" aria-label="تغییر به نقش کارجو" onClick={onSwitchRole}><UiIcon name="swap" size={18} /><span>تغییر نقش</span></button>
          <button className="primary-button dashboard-jobs-button" type="button" onClick={openJobComposer}><UiIcon name="plus" size={18} />ثبت آگهی جدید</button>
        </div>
      </header>

      <div className="dashboard-shell">
        <aside className="dashboard-sidebar">
          <div className="candidate-mini-profile employer-mini-profile">
            <span className="candidate-avatar">{organizationInitials}</span>
            <div><strong>{organizationName}</strong><small>مالک مرکز · {organizationCity}</small></div>
          </div>
          <EmployerNav activeTab={activeTab} onTabChange={onTabChange} />
          <div className="organization-verification"><span><UiIcon name="seal-check" size={19} /></span><div><strong>{isOperational ? workspace?.organization.verificationStatus === 'verified' ? 'مرکز تأییدشده' : workspace ? 'مرکز در انتظار بررسی' : 'مرکز هنوز ثبت نشده' : 'مرکز نمونه تأییدشده'}</strong><small>{isOperational ? workspace ? 'وضعیت از داده پایدار خوانده می‌شود.' : 'از بخش مرکز، شعبه اصلی را بسازید.' : 'این نشان فقط برای نمایش تجربه کاربری است.'}</small></div></div>
          <button className="dashboard-signout" type="button" onClick={onSignOut}><UiIcon name="sign-out" size={18} />{isOperational ? 'خروج از حساب' : 'خروج از حساب آزمایشی'}</button>
        </aside>

        <section id="employer-dashboard-content" className="dashboard-content" tabIndex={-1}>
          {activeTab === 'home' && (
            <div className="dashboard-view" aria-labelledby="employer-home-title">
              <div className="dashboard-page-head"><div><p>نمای امروز مرکز</p><h1 id="employer-home-title">استخدام را روشن و مرحله‌به‌مرحله پیش ببرید</h1></div><button className="primary-button" type="button" onClick={openJobComposer}>ثبت آگهی جدید</button></div>

              <section className="employer-overview-card">
                <div><span className="overview-label">یک اقدام مهم امروز</span><h2>۳ متقاضی تازه منتظر بررسی‌اند</h2><p>مرور اولیه درخواست‌های تازه، زمان پاسخ مرکز و احتمال ادامه فرایند را بهتر می‌کند.</p></div>
                <button className="secondary-button on-blue" type="button" onClick={() => onTabChange('candidates')}>بررسی متقاضیان</button>
                <span className="employer-overview-art" aria-hidden="true">۳</span>
              </section>

              <div className="dashboard-stat-grid employer-stat-grid" aria-label="خلاصه عملکرد مرکز">
                <article><span className="stat-glyph blue"><UiIcon name="briefcase" size={23} /></span><div><strong>{activeJobs.toLocaleString('fa-IR')}</strong><small>آگهی در جریان</small></div><em>یک جایگاه رایگان</em></article>
                <article><span className="stat-glyph green"><UiIcon name="users" size={23} /></span><div><strong>{applicants.length.toLocaleString('fa-IR')}</strong><small>متقاضی این هفته</small></div><em>۳ مورد تازه</em></article>
                <article><span className="stat-glyph violet"><UiIcon name="calendar" size={23} /></span><div><strong>{interviews.length.toLocaleString('fa-IR')}</strong><small>مصاحبه در جریان</small></div><em>یک مورد تنظیم‌شده</em></article>
              </div>

              <div className="dashboard-two-column employer-home-columns">
                <section className="dashboard-panel">
                  <div className="dashboard-panel-head"><div><h2>متقاضیان تازه</h2><p>بر اساس جدیدترین درخواست مرتب شده‌اند.</p></div><button type="button" onClick={() => onTabChange('candidates')}>مشاهده همه</button></div>
                  {applicants.slice(0, 4).map((applicant) => (
                    <article className="employer-candidate-compact" key={applicant.id}>
                      <span>{applicant.initials}</span><div><strong>{applicant.name}</strong><small>{applicant.profession} · {applicant.experience}</small></div><time>{applicant.appliedAt}</time>
                    </article>
                  ))}
                </section>
                <section className="dashboard-panel job-health-panel">
                  <div className="dashboard-panel-head"><div><h2>عملکرد آگهی‌ها</h2><p>خلاصه بازدید و درخواست.</p></div><button type="button" onClick={() => onTabChange('jobs')}>مدیریت</button></div>
                  {jobs.filter((job) => job.status !== 'draft').map((job) => (
                    <button type="button" key={job.id} onClick={() => { setSelectedJobId(job.id); onTabChange('jobs'); }}><div><strong>{job.title}</strong><small>{job.views.toLocaleString('fa-IR')} بازدید</small></div><span>{job.applicants.toLocaleString('fa-IR')}<small>درخواست</small></span></button>
                  ))}
                  <div className="quota-note"><span>{isOperational && workspace ? `${workspace.quota.usedActiveSlots.toLocaleString('fa-IR')} از ${(workspace.quota.freeActiveSlots + workspace.quota.bonusActiveSlots).toLocaleString('fa-IR')}` : '۱ از ۱'}</span><p><strong>جایگاه رایگان فعال</strong> سهمیه بیشتر در پایلوت توسط مدیر فعال می‌شود.</p></div>
                </section>
              </div>
            </div>
          )}

          {activeTab === 'jobs' && (
            <div className="dashboard-view" aria-labelledby="employer-jobs-title">
              <div className="dashboard-page-head"><div><p>مدیریت فرصت‌ها</p><h1 id="employer-jobs-title">آگهی‌های مرکز</h1></div><button className="primary-button" type="button" onClick={() => jobComposerOpen ? setJobComposerOpen(false) : openJobComposer()}>{jobComposerOpen ? 'بستن فرم' : 'ثبت آگهی جدید'}</button></div>
              {!jobComposerOpen && <div className="dashboard-demo-info"><span>i</span><p><strong>{isOperational ? workspaceState === 'loading' ? 'در حال خواندن آگهی‌های مرکز…' : workspaceState === 'error' ? 'خواندن فضای کاری مرکز ممکن نشد.' : account.organizationId ? 'این بخش به داده پایدار متصل است.' : 'ابتدا مرکز را ثبت کنید.' : 'این بخش نمایشی است.'}</strong> {isOperational ? account.organizationId ? 'پیش‌نویس‌ها خصوصی می‌مانند و ارسال نهایی وارد صف بررسی می‌شود.' : 'در بخش مرکز، نام و شعبه اصلی را ذخیره کنید.' : 'آگهی ساخته‌شده فقط تا تازه‌سازی صفحه باقی می‌ماند و برای کسی منتشر نمی‌شود.'}</p></div>}

              {jobComposerOpen && (
                <JobWizard
                  defaultCity={account.city || 'تهران'}
                  branches={workspace?.branches.filter((branch) => branch.status === 'active').map((branch) => ({ id: branch.id, publicName: branch.publicName, cityName: branch.cityName }))}
                  organizationName={organizationName}
                  persistenceMode={isOperational ? 'operational' : 'demo'}
                  onCancel={() => setJobComposerOpen(false)}
                  onFinish={(submission, mode) => void saveWizardJob(submission, mode)}
                />
              )}

              {!jobComposerOpen && <div className="employer-job-list">
                {jobs.map((job) => (
                  <article className={`employer-job-card ${selectedJob?.id === job.id ? 'selected' : ''}`} key={job.id} onClick={() => setSelectedJobId(job.id)}>
                    <div className="employer-job-main"><div className="job-title-line"><span className="application-logo">+</span><div><h2>{job.title}</h2><p>{job.branch} · {job.city}{job.district ? `، ${job.district}` : ''}</p>{job.showApproximateLocation && <small className="employer-location-cue">◉ محدوده تقریبی فعال است</small>}</div></div><span className={jobStatusClass(job.status)}>{job.statusLabel}</span></div>
                    <div className="employer-job-metrics"><span><strong>{job.views.toLocaleString('fa-IR')}</strong><small>بازدید</small></span><span><strong>{job.applicants.toLocaleString('fa-IR')}</strong><small>درخواست</small></span><span><strong>{job.published}</strong><small>آخرین تغییر</small></span></div>
                    <div className="employer-job-actions"><button type="button" disabled={job.status === 'draft' || job.status === 'closed'} onClick={() => { setSelectedJobId(job.id); onTabChange('candidates'); }}>مشاهده متقاضیان</button>{job.status === 'draft' || job.status === 'paused' ? <button type="button" onClick={() => void transitionJob(job, 'publish')}>ارسال برای بررسی</button> : job.status === 'active' || job.status === 'pending' ? <button type="button" onClick={() => void transitionJob(job, 'pause')}>توقف آگهی</button> : null}<button type="button" disabled={job.status === 'closed'} onClick={() => void transitionJob(job, 'close')}>بستن</button></div>
                  </article>
                ))}
              </div>}
            </div>
          )}

          {activeTab === 'candidates' && (
            <div className="dashboard-view" aria-labelledby="candidates-title">
              <div className="dashboard-page-head"><div><p>مرتب‌شده بر اساس جدیدترین</p><h1 id="candidates-title">متقاضیان آگهی‌ها</h1></div></div>
              <div className="candidate-toolbar">
                <label><span>آگهی</span><select value={selectedJobId} onChange={(event) => setSelectedJobId(event.target.value)}><option value="all">همه آگهی‌ها</option>{jobs.map((job) => <option value={job.id} key={job.id}>{job.title}</option>)}</select></label>
                <div className="application-filters" aria-label="فیلتر مرحله متقاضی">
                  <button className={candidateFilter === 'all' ? 'active' : ''} type="button" aria-pressed={candidateFilter === 'all'} onClick={() => setCandidateFilter('all')}>همه</button>
                  <button className={candidateFilter === 'new' ? 'active' : ''} type="button" aria-pressed={candidateFilter === 'new'} onClick={() => setCandidateFilter('new')}>جدید</button>
                  <button className={candidateFilter === 'review' ? 'active' : ''} type="button" aria-pressed={candidateFilter === 'review'} onClick={() => setCandidateFilter('review')}>بررسی</button>
                  <button className={candidateFilter === 'interview' ? 'active' : ''} type="button" aria-pressed={candidateFilter === 'interview'} onClick={() => setCandidateFilter('interview')}>مصاحبه</button>
                </div>
              </div>
              <div className="candidate-access-note"><span>◉</span><p><strong>{isOperational ? operationalState === 'loading' ? 'در حال دریافت متقاضیان…' : operationalState === 'error' ? 'دریافت متقاضیان ممکن نشد.' : 'دسترسی احرازشده و محدود به همین مرکز است.' : 'دسترسی ثبت می‌شود.'}</strong> {isOperational ? 'snapshot زمان ارسال و تاریخچه وضعیت از مسیر محافظت‌شده خوانده می‌شوند.' : 'در محصول اصلی، شماره و نسخه رزومه فقط پس از درخواست داخلی و برای اعضای فعال همین مرکز نمایش داده می‌شود. تمام افراد این نمونه ساختگی‌اند.'}</p></div>
              <div className="employer-applicant-list">
                {visibleApplicants.map((applicant) => (
                  <article className="employer-applicant-card" key={applicant.id}>
                    <div className="applicant-identity"><span>{applicant.initials}</span><div><div className="applicant-name-line"><h2>{applicant.name}</h2>{applicant.verified && <b>مدارک بررسی‌شده</b>}</div><p>{applicant.profession} · {applicant.city} · {applicant.experience}</p></div><span className={`candidate-status ${applicant.status}`}>{applicant.statusLabel}</span></div>
                    <div className="applicant-facts"><span><small>زمان درخواست</small><strong>{applicant.appliedAt}</strong></span><span><small>نوع همکاری مطلوب</small><strong>تمام‌وقت</strong></span><span><small>شیفت مطلوب</small><strong>چرخشی</strong></span><span><small>آمادگی شروع</small><strong>دو هفته آینده</strong></span></div>
                    <div className="applicant-card-footer"><div className="applicant-private-preview"><span>رز</span><p><strong>{isOperational ? 'نسخه رزومه زمان ارسال' : 'رزومه و شماره نمونه'}</strong><small>{isOperational ? 'بلیت پنج‌دقیقه‌ای و ثبت دسترسی' : 'مشاهده فقط برای توضیح جریان دسترسی'}</small></p></div><div className="applicant-actions"><button type="button" onClick={() => void downloadApplicantResume(applicant.id)}>{isOperational ? 'دریافت رزومه' : 'رزومه نمونه'}</button><button type="button" onClick={() => void changeApplicantStatus(applicant.id, 'review', 'در حال بررسی')}>بررسی رزومه</button><button type="button" className="engagement-open-button" onClick={() => setEngagementTarget({ id: applicant.id, tab: 'messages' })}>پیام</button><button className="interview-action" type="button" disabled={isOperational && applicant.status === 'new'} title={isOperational && applicant.status === 'new' ? 'ابتدا رزومه را وارد مرحله بررسی کنید' : undefined} onClick={() => setEngagementTarget({ id: applicant.id, tab: 'interview' })}>پیشنهاد مصاحبه</button><button className="reject-action" type="button" onClick={() => void changeApplicantStatus(applicant.id, 'rejected', 'ردشده')}>رد</button></div></div>
                  </article>
                ))}
                {visibleApplicants.length === 0 && <div className="dashboard-empty"><span>مت</span><h2>متقاضی‌ای در این فیلتر نیست</h2><p>آگهی یا مرحله دیگری را انتخاب کنید.</p></div>}
              </div>
            </div>
          )}

          {activeTab === 'interviews' && (
            <div className="dashboard-view" aria-labelledby="interviews-title">
              <div className="dashboard-page-head"><div><p>هماهنگی در یک مسیر</p><h1 id="interviews-title">مصاحبه‌ها</h1></div><button className="secondary-button" type="button" onClick={() => onTabChange('candidates')}>انتخاب متقاضی</button></div>
              <div className="interview-summary-row"><article><span>۲</span><div><strong>در انتظار انتخاب زمان</strong><small>پیشنهاد برای متقاضی ارسال شده است</small></div></article><article><span className="green">۱</span><div><strong>مصاحبه تنظیم‌شده</strong><small>برای چهارشنبه این هفته</small></div></article></div>
              <div className="interview-list">
                {interviews.map((applicant, index) => (
                  <article className="dashboard-panel interview-card" key={applicant.id}>
                    <div className="interview-person"><span>{applicant.initials}</span><div><h2>{applicant.name}</h2><p>{applicant.profession} · {jobs.find((job) => job.id === applicant.jobId)?.title}</p></div><span className={`candidate-status ${applicant.status}`}>{applicant.statusLabel}</span></div>
                    {applicant.status === 'scheduled' ? (
                      <div className="scheduled-interview"><div><small>زمان قطعی</small><strong>چهارشنبه، ۲۸ مرداد · ساعت ۱۶:۰۰</strong></div><div><small>نحوه مصاحبه</small><strong>حضوری · شعبه ونک</strong></div></div>
                    ) : (
                      <div className="interview-time-options"><p>زمان‌های پیشنهادی داخل پرونده درخواست مدیریت می‌شوند.</p><div><button type="button" onClick={() => setEngagementTarget({ id: applicant.id, tab: 'interview' })}>مشاهده و مدیریت زمان‌ها</button></div></div>
                    )}
                    <div className="interview-footer"><small>{index === 0 ? 'آخرین تغییر: امروز' : 'آخرین تغییر: دیروز'}</small><button type="button" onClick={() => setEngagementTarget({ id: applicant.id, tab: 'messages' })}>ارسال پیام</button></div>
                  </article>
                ))}
              </div>
            </div>
          )}

          {activeTab === 'organization' && (
            <div className="dashboard-view" aria-labelledby="organization-title">
              <div className="dashboard-page-head"><div><p>پروفایل کارفرما</p><h1 id="organization-title">مرکز و اعضا</h1></div></div>
              <form className="dashboard-profile-form" onSubmit={saveOrganization}>
                <section className="dashboard-panel organization-profile-panel">
                  <div className="organization-heading"><span>{organizationInitials}</span><div><h2>{organizationName}</h2><p>مرکز خصوصی · {organizationCity}</p><b>{isOperational ? workspace ? workspace.organization.verificationStatus === 'verified' ? 'تأییدشده' : 'در انتظار بررسی' : 'ثبت‌نشده' : 'نمونه تأییدشده'}</b></div></div>
                  <div className="profile-fields-grid"><label><span>نام مرکز</span><input value={organizationName} onChange={(event) => setOrganizationName(event.target.value)} /></label><label><span>نوع مرکز</span><select value={organizationType} onChange={(event) => setOrganizationType(event.target.value as EmployerOrganizationType)}><option value="clinic">درمانگاه</option><option value="hospital">بیمارستان</option><option value="medical_office">مطب</option><option value="laboratory">آزمایشگاه</option><option value="pharmacy">داروخانه</option><option value="rehabilitation_center">مرکز توان‌بخشی</option><option value="dental_center">مرکز دندان‌پزشکی</option><option value="home_care">هوم‌کر</option><option value="company">شرکت</option><option value="other">سایر</option></select></label><IranLocationFields city={organizationCity} onCityChange={setOrganizationCity} cityLabel="شهر اصلی" required /></div>
                  <label className="wide-text-field"><span>معرفی کوتاه مرکز</span><textarea value={organizationIntroduction} onChange={(event) => setOrganizationIntroduction(event.target.value)} placeholder="خدمات اصلی، محیط کار و ویژگی‌های مرکز را کوتاه و روشن بنویسید." /></label>
                  {isOperational && !account.organizationId && <div className="profile-fields-grid"><label><span>محدوده شعبه اصلی</span><input value={branchDraft.district} onChange={(event) => setBranchDraft((current) => ({ ...current, district: event.target.value }))} placeholder="مثلاً پاسداران" /></label><label><span>نشانی دقیق شعبه اصلی · خصوصی</span><input value={branchDraft.addressPrivate} onChange={(event) => setBranchDraft((current) => ({ ...current, addressPrivate: event.target.value }))} /></label></div>}
                </section>
                <section className="dashboard-panel">
                  <div className="dashboard-panel-head"><div><h2>شعب مرکز</h2><p>نشانی دقیق خصوصی می‌ماند و فقط شهر و محدوده عمومی نمایش داده می‌شود.</p></div><button type="button" disabled={isOperational && !account.organizationId} onClick={() => setBranchComposerOpen((open) => !open)}>{branchComposerOpen ? 'بستن فرم' : 'افزودن شعبه'}</button></div>
                  {branchComposerOpen && <div className="branch-inline-form"><label><span>نام شعبه</span><input value={branchDraft.publicName} onChange={(event) => setBranchDraft((current) => ({ ...current, publicName: event.target.value }))} placeholder="مثلاً شعبه ونک" /></label><IranLocationFields city={branchDraft.cityName} onCityChange={(cityName) => setBranchDraft((current) => ({ ...current, cityName }))} required /><label><span>محدوده عمومی</span><input value={branchDraft.district} onChange={(event) => setBranchDraft((current) => ({ ...current, district: event.target.value }))} placeholder="مثلاً ونک" /></label><label><span>نشانی دقیق · خصوصی</span><input value={branchDraft.addressPrivate} onChange={(event) => setBranchDraft((current) => ({ ...current, addressPrivate: event.target.value }))} /></label><button className="primary-button" type="button" onClick={() => void createBranch()}>ذخیره شعبه</button></div>}
                  <div className="organization-list">{isOperational && workspace ? workspace.branches.map((branch, index) => <article key={branch.id}><span>{(index + 1).toLocaleString('fa-IR')}</span><div><strong>{branch.publicName}</strong><small>{branch.cityName}{branch.district ? `، محدوده ${branch.district}` : ''} · {branch.status === 'active' ? 'فعال' : 'پنهان'}</small></div>{branch.isPrimary ? <b>مرکز اصلی</b> : <small>نشانی خصوصی محفوظ است</small>}</article>) : <><article><span>۱</span><div><strong>شعبه مرکزی</strong><small>تهران، محدوده پاسداران · فعال</small></div><b>مرکز اصلی</b></article><article><span>۲</span><div><strong>شعبه ونک</strong><small>تهران، محدوده ونک · فعال</small></div><button type="button">ویرایش</button></article></>}</div>
                </section>
                <section className="dashboard-panel">
                  <div className="dashboard-panel-head"><div><h2>اعضای استخدام</h2><p>دو نقش ثابت مالک و مسئول استخدام.</p></div><button type="button" onClick={() => setNotice('دعوت عضو در نسخه اصلی با پیامک و سابقه حسابرسی انجام می‌شود.')}>دعوت عضو</button></div>
                  <div className="organization-list member-list"><article><span>مد</span><div><strong>مدیر مرکز</strong><small>مالک · دسترسی کامل</small></div><b>شما</b></article><article><span>کج</span><div><strong>کارشناس جذب نمونه</strong><small>مسئول استخدام · آگهی و متقاضی</small></div><button type="button">مدیریت دسترسی</button></article></div>
                </section>
                <div className="profile-save-row"><button className="primary-button" type="submit">{isOperational ? account.organizationId ? 'ذخیره تغییرات مرکز' : 'ساخت مرکز و شعبه اصلی' : 'ذخیره تغییرات نمایشی'}</button></div>
              </form>
            </div>
          )}

          {notice && <div className="employer-inline-notice" role="status"><span>{notice}</span><button type="button" onClick={() => setNotice('')} aria-label="بستن پیام">×</button></div>}
        </section>
      </div>

      <div className="dashboard-mobile-nav employer-mobile-nav"><EmployerNav activeTab={activeTab} onTabChange={onTabChange} /></div>
      {engagementTarget && <Suspense fallback={<div className="engagement-overlay"><div className="engagement-state" role="status">در حال آماده‌سازی ارتباطات…</div></div>}><ApplicationEngagement key={engagementTarget.id} applicationId={engagementTarget.id} role="employer" mode={isOperational ? 'operational' : 'demo'} initialTab={engagementTarget.tab} onClose={() => setEngagementTarget(null)} onChange={() => setEngagementRefresh((value) => value + 1)} /></Suspense>}
      {notificationsOpen && <Suspense fallback={<div className="engagement-overlay"><div className="engagement-state" role="status">در حال آماده‌سازی اعلان‌ها…</div></div>}><InAppNotifications mode={isOperational ? 'operational' : 'demo'} onClose={() => setNotificationsOpen(false)} onOpenApplication={(applicationId) => { setNotificationsOpen(false); setEngagementTarget({ id: applicationId, tab: 'messages' }); }} /></Suspense>}
    </main>
  );
}
