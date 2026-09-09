import { canEnterPortal, canManageOrganization, type AuthenticatedPrincipal } from '../domain/access-control.js';
import type { EntityIdProvider, EmployerWorkspaceRepository } from '../contracts/providers.js';
import type {
  CreateEmployerBranchBody,
  CreateEmployerJobBody,
  CreateEmployerOrganizationBody,
  EmployerBranchView,
  EmployerJobView,
  EmployerOrganizationType,
  EmployerWorkspace,
  UpdateEmployerJobBody,
  UpdateEmployerOrganizationBody,
} from '../contracts/employer-workspace.js';
import { OperationalError } from './errors.js';
import { isKnownIranCityPair } from '../reference/iran-locations.js';

const ORGANIZATION_TYPES = new Set<EmployerOrganizationType>([
  'hospital', 'clinic', 'medical_office', 'laboratory', 'pharmacy', 'rehabilitation_center',
  'dental_center', 'home_care', 'company', 'other',
]);
const QUESTION_TYPES = new Set(['short_text', 'long_text', 'number', 'boolean', 'single_choice', 'multiple_choice', 'date', 'file']);

function cleanText(value: unknown, label: string, minimum: number, maximum: number, required = true): string {
  if (typeof value !== 'string') throw new OperationalError('validation_error', `${label} معتبر نیست.`);
  const normalized = value.trim().replace(/[\u200c\s]+/g, ' ');
  if (!normalized && !required) return '';
  if (normalized.length < minimum || normalized.length > maximum) {
    throw new OperationalError('validation_error', `${label} باید بین ${minimum} تا ${maximum} نویسه باشد.`);
  }
  return normalized;
}

function parseLocalizedNumber(value: string): number {
  const normalized = value
    .replace(/[۰-۹]/g, (digit) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(digit)))
    .replace(/[٠-٩]/g, (digit) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(digit)))
    .replace(/[٬,]/g, '')
    .replace('٫', '.');
  return Number(normalized);
}

function requireEmployer(principal: AuthenticatedPrincipal): void {
  if (!canEnterPortal(principal, 'employer')) throw new OperationalError('forbidden', 'نقش کارفرما برای این حساب فعال نیست.');
}

function requireOrganizationAccess(principal: AuthenticatedPrincipal, organizationId: string, action: 'edit_profile' | 'manage_jobs'): void {
  if (!canManageOrganization({ principal, organizationId, action })) {
    throw new OperationalError('forbidden', 'دسترسی فعال به این مرکز ندارید.');
  }
}

function normalizeOrganizationBody(body: CreateEmployerOrganizationBody): CreateEmployerOrganizationBody {
  if (!ORGANIZATION_TYPES.has(body.type)) throw new OperationalError('validation_error', 'نوع مرکز معتبر نیست.');
  const cityId = cleanText(body.primaryBranch?.cityId, 'شناسه شهر', 2, 64);
  const cityName = cleanText(body.primaryBranch?.cityName, 'نام شهر', 2, 64);
  if (!isKnownIranCityPair(cityId, cityName)) throw new OperationalError('validation_error', 'استان و شهر شعبه اصلی در فهرست کشوری معتبر نیست.');
  return {
    publicName: cleanText(body.publicName, 'نام مرکز', 3, 100),
    type: body.type,
    introduction: cleanText(body.introduction ?? '', 'معرفی مرکز', 0, 1200, false),
    primaryBranch: {
      publicName: cleanText(body.primaryBranch?.publicName, 'نام شعبه اصلی', 2, 80),
      cityId,
      cityName,
      district: cleanText(body.primaryBranch?.district ?? '', 'محدوده شعبه', 0, 100, false),
      addressPrivate: cleanText(body.primaryBranch?.addressPrivate ?? '', 'نشانی خصوصی', 0, 500, false),
    },
  };
}

function normalizeBranchBody(body: CreateEmployerBranchBody): CreateEmployerBranchBody {
  const cityId = cleanText(body.cityId, 'شناسه شهر', 2, 64);
  const cityName = cleanText(body.cityName, 'نام شهر', 2, 64);
  if (!isKnownIranCityPair(cityId, cityName)) throw new OperationalError('validation_error', 'استان و شهر شعبه در فهرست کشوری معتبر نیست.');
  return {
    publicName: cleanText(body.publicName, 'نام شعبه', 2, 80),
    cityId,
    cityName,
    district: cleanText(body.district ?? '', 'محدوده شعبه', 0, 100, false),
    addressPrivate: cleanText(body.addressPrivate ?? '', 'نشانی خصوصی', 0, 500, false),
  };
}

function normalizeJobBody(body: CreateEmployerJobBody): CreateEmployerJobBody {
  if (!['draft', 'review'].includes(body.mode)) throw new OperationalError('validation_error', 'حالت ذخیره آگهی معتبر نیست.');
  if (!Number.isInteger(body.openings) || body.openings < 1 || body.openings > 99) throw new OperationalError('validation_error', 'ظرفیت آگهی باید بین ۱ تا ۹۹ باشد.');
  if (!Array.isArray(body.alternativeOccupations) || body.alternativeOccupations.length > 4) throw new OperationalError('validation_error', 'حداکثر چهار حرفه جایگزین مجاز است.');
  if (!Array.isArray(body.questions) || body.questions.length > 10) throw new OperationalError('validation_error', 'حداکثر ده پرسش سفارشی مجاز است.');
  if (body.showApproximateLocation && (!Number.isFinite(body.publicLatitude) || !Number.isFinite(body.publicLongitude)
    || body.publicLatitude < 24 || body.publicLatitude > 40 || body.publicLongitude < 43 || body.publicLongitude > 64)) {
    throw new OperationalError('validation_error', 'محدوده عمومی باید داخل ایران باشد.');
  }
  const questions = body.questions.map((question, index) => {
    if (!QUESTION_TYPES.has(question.type)) throw new OperationalError('validation_error', `نوع پرسش ${index + 1} معتبر نیست.`);
    const prompt = cleanText(question.prompt, `متن پرسش ${index + 1}`, 3, 300);
    const options = question.options?.map((option) => cleanText(option, 'گزینه پرسش', 1, 100)).filter(Boolean);
    if (['single_choice', 'multiple_choice'].includes(question.type) && (!options || options.length < 2 || options.length > 20)) {
      throw new OperationalError('validation_error', `پرسش ${index + 1} باید بین دو تا بیست گزینه داشته باشد.`);
    }
    if (question.condition && (!Number.isInteger(question.condition.questionIndex)
      || question.condition.questionIndex < 0 || question.condition.questionIndex >= index)) {
      throw new OperationalError('validation_error', `شرط پرسش ${index + 1} باید به یکی از پرسش‌های قبلی وابسته باشد.`);
    }
    return { ...question, prompt, options };
  });
  const normalized: CreateEmployerJobBody = {
    ...body,
    branchId: cleanText(body.branchId, 'شعبه', 1, 100),
    title: cleanText(body.title, 'عنوان آگهی', body.mode === 'review' ? 5 : 1, 140),
    primaryOccupation: cleanText(body.primaryOccupation, 'حرفه اصلی', body.mode === 'review' ? 2 : 0, 100, body.mode === 'review'),
    alternativeOccupations: body.alternativeOccupations.map((item) => cleanText(item, 'حرفه جایگزین', 2, 100)),
    specialty: cleanText(body.specialty ?? '', 'تخصص', 0, 100, false),
    serviceLine: cleanText(body.serviceLine ?? '', 'زمینه خدمت', 0, 100, false),
    professionalRole: cleanText(body.professionalRole ?? '', 'جایگاه حرفه‌ای', 0, 100, false),
    city: cleanText(body.city, 'شهر', 2, 64),
    district: cleanText(body.district ?? '', 'محدوده عمومی', 0, 100, false),
    privateAddress: cleanText(body.privateAddress ?? '', 'نشانی خصوصی', 0, 500, false),
    workplaceType: cleanText(body.workplaceType, 'نوع مرکز', 2, 100),
    employmentType: cleanText(body.employmentType, 'نوع همکاری', 2, 100),
    shift: cleanText(body.shift, 'شیفت', 2, 100),
    degree: cleanText(body.degree ?? '', 'مدرک', body.mode === 'review' ? 2 : 0, 100, body.mode === 'review'),
    experience: cleanText(body.experience ?? '', 'سابقه', 0, 100, false),
    planStatus: cleanText(body.planStatus ?? '', 'وضعیت طرح', 0, 100, false),
    licenseArea: cleanText(body.licenseArea ?? '', 'محدوده مجوز', 0, 100, false),
    skills: cleanText(body.skills ?? '', 'مهارت‌ها', 0, 1000, false),
    responsibilities: cleanText(body.responsibilities ?? '', 'شرح وظایف', body.mode === 'review' ? 10 : 0, 4000, body.mode === 'review'),
    specialConditionsReason: cleanText(body.specialConditionsReason ?? '', 'دلیل شرایط فردی', 0, 1000, false),
    compensationLabel: cleanText(body.compensationLabel, 'نمایش حقوق', 2, 160),
    questions,
  };
  if (!Array.isArray(normalized.weekdays) || normalized.weekdays.length > 7) throw new OperationalError('validation_error', 'روزهای کاری معتبر نیستند.');
  if (normalized.detailedSchedule && (!normalized.weekdays.length || !/^\d{2}:\d{2}$/.test(normalized.startTime) || !/^\d{2}:\d{2}$/.test(normalized.endTime))) {
    throw new OperationalError('validation_error', 'برای برنامه دقیق، روزها و بازه ساعت لازم است.');
  }
  if (normalized.requiresLocationLicense && !normalized.licenseArea) throw new OperationalError('validation_error', 'محدوده اعتبار مجوز لازم است.');
  if (normalized.specialConditionsEnabled && (normalized.genderPreference !== 'بدون ترجیح' || normalized.agePreference) && !normalized.specialConditionsReason) {
    throw new OperationalError('validation_error', 'دلیل استفاده از شرایط فردی لازم است.');
  }
  if (normalized.compensationBasis === 'بازه حقوق') {
    const minimum = parseLocalizedNumber(normalized.minimumCompensation);
    const maximum = parseLocalizedNumber(normalized.maximumCompensation);
    if (!Number.isFinite(minimum) || !Number.isFinite(maximum) || minimum <= 0 || maximum < minimum) {
      throw new OperationalError('validation_error', 'بازه حقوق معتبر نیست.');
    }
  }
  if (normalized.compensationBasis === 'درصدی') {
    const percentage = parseLocalizedNumber(normalized.percentage);
    if (!Number.isFinite(percentage) || percentage <= 0 || percentage > 100) throw new OperationalError('validation_error', 'درصد همکاری معتبر نیست.');
  }
  return normalized;
}

export class EmployerWorkspaceService {
  constructor(private readonly dependencies: { repository: EmployerWorkspaceRepository; ids: EntityIdProvider }) {}

  async read(principal: AuthenticatedPrincipal, organizationId: string, now: string): Promise<EmployerWorkspace> {
    requireOrganizationAccess(principal, organizationId, 'manage_jobs');
    const workspace = await this.dependencies.repository.readWorkspace(organizationId, now);
    if (!workspace) throw new OperationalError('not_found', 'مرکز پیدا نشد.');
    return workspace;
  }

  async createOrganization(principal: AuthenticatedPrincipal, body: CreateEmployerOrganizationBody, now: string): Promise<EmployerWorkspace> {
    requireEmployer(principal);
    if (await this.dependencies.repository.countOwnedOrganizations(principal.userId) >= 1) {
      throw new OperationalError('conflict', 'این حساب از قبل مالک یک مرکز است.');
    }
    const normalized = normalizeOrganizationBody(body);
    const organizationId = this.dependencies.ids.create('organization');
    await this.dependencies.repository.createOrganization({
      organizationId,
      membershipId: this.dependencies.ids.create('organization_member'),
      branchId: this.dependencies.ids.create('organization_branch'),
      ownerUserId: principal.userId,
      body: normalized,
      now,
    });
    const workspace = await this.dependencies.repository.readWorkspace(organizationId, now);
    if (!workspace) throw new OperationalError('provider_unavailable', 'مرکز ساخته شد اما خواندن آن ممکن نشد.');
    return workspace;
  }

  async updateOrganization(principal: AuthenticatedPrincipal, organizationId: string, body: UpdateEmployerOrganizationBody, now: string): Promise<EmployerWorkspace> {
    requireOrganizationAccess(principal, organizationId, 'edit_profile');
    if (!ORGANIZATION_TYPES.has(body.type)) throw new OperationalError('validation_error', 'نوع مرکز معتبر نیست.');
    const normalized = {
      publicName: cleanText(body.publicName, 'نام مرکز', 3, 100),
      type: body.type,
      introduction: cleanText(body.introduction ?? '', 'معرفی مرکز', 0, 1200, false),
      expectedUpdatedAt: cleanText(body.expectedUpdatedAt, 'نسخه مرکز', 10, 64),
    };
    if (!await this.dependencies.repository.updateOrganization({ organizationId, body: normalized, now })) {
      throw new OperationalError('conflict', 'اطلاعات مرکز تغییر کرده است؛ صفحه را تازه کنید.');
    }
    return this.read(principal, organizationId, now);
  }

  async createBranch(principal: AuthenticatedPrincipal, organizationId: string, body: CreateEmployerBranchBody, now: string): Promise<EmployerBranchView> {
    requireOrganizationAccess(principal, organizationId, 'edit_profile');
    const workspace = await this.dependencies.repository.readWorkspace(organizationId, now);
    if (!workspace) throw new OperationalError('not_found', 'مرکز پیدا نشد.');
    if (workspace.branches.length >= 20) throw new OperationalError('conflict', 'حداکثر بیست شعبه برای هر مرکز مجاز است.');
    return this.dependencies.repository.createBranch({
      organizationId,
      branchId: this.dependencies.ids.create('organization_branch'),
      body: normalizeBranchBody(body),
      now,
    });
  }

  async createJob(principal: AuthenticatedPrincipal, organizationId: string, body: CreateEmployerJobBody, now: string): Promise<EmployerJobView> {
    requireOrganizationAccess(principal, organizationId, 'manage_jobs');
    const normalized = normalizeJobBody(body);
    if (await this.dependencies.repository.findBranchOrganizationId(normalized.branchId) !== organizationId) {
      throw new OperationalError('validation_error', 'شعبه انتخاب‌شده متعلق به این مرکز نیست.');
    }
    const workspace = await this.dependencies.repository.readWorkspace(organizationId, now);
    if (!workspace) throw new OperationalError('not_found', 'مرکز پیدا نشد.');
    const branch = workspace.branches.find((item) => item.id === normalized.branchId && item.status === 'active');
    if (!branch) throw new OperationalError('validation_error', 'شعبه انتخاب‌شده فعال نیست.');
    normalized.city = branch.cityName;
    if (!normalized.district) normalized.district = branch.district;
    if (!normalized.privateAddress) normalized.privateAddress = branch.addressPrivate;
    if (normalized.showApproximateLocation && !normalized.district) {
      throw new OperationalError('validation_error', 'برای نمایش نقشه، محدوده عمومی لازم است.');
    }
    if (normalized.mode === 'review' && workspace.quota.availableActiveSlots < 1) {
      throw new OperationalError('conflict', 'جایگاه رایگان مرکز در حال استفاده است؛ آگهی را پیش‌نویس ذخیره کنید.');
    }
    const expiresAt = normalized.mode === 'review'
      ? new Date(Date.parse(now) + 30 * 24 * 60 * 60 * 1000).toISOString()
      : undefined;
    return this.dependencies.repository.createJob({
      organizationId,
      jobId: this.dependencies.ids.create('job'),
      locationId: this.dependencies.ids.create('job_location'),
      creatorUserId: principal.userId,
      body: normalized,
      status: normalized.mode === 'review' ? 'published_pending_review' : 'draft',
      questionIds: normalized.questions.map(() => this.dependencies.ids.create('job_question')),
      now,
      expiresAt,
    });
  }

  async transitionJob(principal: AuthenticatedPrincipal, organizationId: string, jobId: string, body: UpdateEmployerJobBody, now: string): Promise<EmployerWorkspace> {
    requireOrganizationAccess(principal, organizationId, 'manage_jobs');
    if (!['publish', 'pause', 'close'].includes(body.action) || typeof body.expectedUpdatedAt !== 'string') {
      throw new OperationalError('validation_error', 'اقدام آگهی معتبر نیست.');
    }
    const workspace = await this.dependencies.repository.readWorkspace(organizationId, now);
    const job = workspace?.jobs.find((item) => item.id === jobId);
    if (!workspace || !job) throw new OperationalError('not_found', 'آگهی برای این مرکز پیدا نشد.');
    if (body.action === 'publish' && job.status !== 'draft' && job.status !== 'paused') throw new OperationalError('conflict', 'این آگهی قابل ارسال برای بررسی نیست.');
    if (body.action === 'publish' && workspace.quota.availableActiveSlots < 1) throw new OperationalError('conflict', 'سهمیه آگهی فعال مرکز تکمیل است.');
    const target = body.action === 'publish' ? 'published_pending_review' : body.action === 'pause' ? 'paused' : 'closed';
    const fromStatuses = body.action === 'publish' ? ['draft', 'paused'] as const : ['published_pending_review', 'active_verified'] as const;
    if (!await this.dependencies.repository.transitionJob({
      organizationId,
      jobId,
      expectedUpdatedAt: body.expectedUpdatedAt,
      fromStatuses: [...fromStatuses],
      status: target,
      now,
      expiresAt: body.action === 'publish' ? new Date(Date.parse(now) + 30 * 24 * 60 * 60 * 1000).toISOString() : undefined,
    })) throw new OperationalError('conflict', 'آگهی تغییر کرده است؛ صفحه را تازه کنید.');
    return this.read(principal, organizationId, now);
  }
}
