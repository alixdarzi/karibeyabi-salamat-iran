import type { CandidateProfileBundle, UpdateCandidateProfileBody } from '../contracts/api-v1.js';
import type { CandidateProfileRepository, EntityIdProvider, PrivateFileRepository } from '../contracts/providers.js';
import { canEnterPortal, type AuthenticatedPrincipal } from '../domain/access-control.js';
import type { CandidateProfile, CompensationTerms, EmploymentType, ShiftType } from '../domain/model.js';
import { OperationalError } from './errors.js';

const EMPLOYMENT_TYPES: readonly EmploymentType[] = ['full_time', 'part_time', 'contract', 'temporary', 'per_shift', 'percentage_based'];
const SHIFT_TYPES: readonly ShiftType[] = ['morning', 'evening', 'night', 'rotating', 'flexible'];
const COMPENSATION_BASES: readonly CompensationTerms['basis'][] = ['fixed', 'range', 'negotiable', 'hourly', 'per_shift', 'percentage'];
const SETTLEMENT_PERIODS = ['monthly', 'weekly', 'daily', 'per_shift', 'per_case', 'negotiable'] as const;

export interface CandidateProfileServiceDependencies {
  profiles: CandidateProfileRepository;
  privateFiles: PrivateFileRepository;
  ids: EntityIdProvider;
}

function assertCandidate(principal: AuthenticatedPrincipal): void {
  if (!canEnterPortal(principal, 'candidate')) {
    throw new OperationalError('forbidden', 'فقط کارجوی فعال می‌تواند پروفایل حرفه‌ای را مدیریت کند.');
  }
}

function normalizedList(values: unknown, label: string, allowed?: readonly string[]): string[] {
  if (values === undefined) return [];
  if (!Array.isArray(values) || values.length > 20 || values.some((item) => typeof item !== 'string')) {
    throw new OperationalError('validation_error', `${label} معتبر نیست.`);
  }
  const unique = [...new Set(values.map((item) => item.trim()).filter(Boolean))];
  if (allowed && unique.some((item) => !allowed.includes(item))) {
    throw new OperationalError('validation_error', `${label} شامل گزینه نامعتبر است.`);
  }
  return unique;
}

function normalizeCompensation(value: UpdateCandidateProfileBody['expectedCompensation']): CompensationTerms | undefined {
  if (value === undefined || value === null) return undefined;
  if (!value || typeof value !== 'object' || !COMPENSATION_BASES.includes(value.basis)) {
    throw new OperationalError('validation_error', 'حقوق مورد انتظار معتبر نیست.');
  }
  const numbers = [value.minimumRials, value.maximumRials, value.percentage].filter((item) => item !== undefined);
  if (numbers.some((item) => typeof item !== 'number' || !Number.isFinite(item) || item < 0)) {
    throw new OperationalError('validation_error', 'مقادیر حقوق مورد انتظار معتبر نیست.');
  }
  if (value.settlementPeriod && !SETTLEMENT_PERIODS.includes(value.settlementPeriod)) {
    throw new OperationalError('validation_error', 'دوره پرداخت معتبر نیست.');
  }
  if (value.minimumRials !== undefined && value.maximumRials !== undefined && value.minimumRials > value.maximumRials) {
    throw new OperationalError('validation_error', 'حداقل حقوق نمی‌تواند از حداکثر بیشتر باشد.');
  }
  const displayText = value.displayText?.trim();
  if (displayText && displayText.length > 120) throw new OperationalError('validation_error', 'متن حقوق مورد انتظار بیش از حد طولانی است.');
  return { ...value, ...(displayText ? { displayText } : { displayText: undefined }) };
}

function completionPercent(profile: CandidateProfile): number {
  let score = 25;
  if (profile.displayName) score += 10;
  if (profile.preferredCityIds.length) score += 15;
  if (profile.preferredEmploymentTypes.length) score += 10;
  if (profile.preferredShifts.length) score += 10;
  if (profile.expectedCompensation) score += 10;
  if (profile.education.length) score += 10;
  if (profile.workExperience.length || profile.skills.length) score += 10;
  return Math.min(score, 100);
}

export class CandidateProfileService {
  constructor(private readonly dependencies: CandidateProfileServiceDependencies) {}

  async read(principal: AuthenticatedPrincipal): Promise<CandidateProfileBundle> {
    assertCandidate(principal);
    const profile = await this.dependencies.profiles.findCandidateProfileByUserId(principal.userId);
    if (!profile) return { profile: null, currentResume: null, applicationReady: false };
    const version = await this.dependencies.profiles.findCurrentResumeVersion(profile.id);
    if (!version) return { profile, currentResume: null, applicationReady: false };
    const file = await this.dependencies.privateFiles.findById(version.fileId);
    const ownedResume = file && file.ownerUserId === principal.userId && file.purpose === 'resume' && !file.deletedAt;
    if (!ownedResume) return { profile, currentResume: null, applicationReady: false };
    return {
      profile,
      currentResume: { version, scanStatus: file.scanStatus },
      applicationReady: file.scanStatus === 'clean',
    };
  }

  async update(principal: AuthenticatedPrincipal, body: UpdateCandidateProfileBody, now: string): Promise<CandidateProfileBundle> {
    assertCandidate(principal);
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw new OperationalError('validation_error', 'اطلاعات پروفایل معتبر نیست.');
    const occupationId = typeof body.occupationId === 'string' ? body.occupationId.trim() : '';
    if (!occupationId || occupationId.length > 100) throw new OperationalError('validation_error', 'حرفه باید انتخاب شود.');
    const suppliedDisplayName = body.displayName?.trim();
    if (suppliedDisplayName && suppliedDisplayName.length > 100) throw new OperationalError('validation_error', 'نام نمایشی بیش از حد طولانی است.');
    const suppliedAvailableFrom = body.availableFrom?.trim();
    if (suppliedAvailableFrom && !/^\d{4}-\d{2}-\d{2}$/.test(suppliedAvailableFrom)) throw new OperationalError('validation_error', 'تاریخ آمادگی شروع معتبر نیست.');

    const current = await this.dependencies.profiles.findCandidateProfileByUserId(principal.userId);
    const next: CandidateProfile = {
      id: current?.id ?? this.dependencies.ids.create('candidate_profile'),
      userId: principal.userId,
      displayName: body.displayName === undefined ? current?.displayName : suppliedDisplayName || undefined,
      occupationId,
      specialtyIds: current?.specialtyIds ?? [],
      serviceLineIds: current?.serviceLineIds ?? [],
      preferredCityIds: body.preferredCityIds === undefined
        ? current?.preferredCityIds ?? []
        : normalizedList(body.preferredCityIds, 'شهرهای مطلوب'),
      education: current?.education ?? [],
      workExperience: current?.workExperience ?? [],
      skills: current?.skills ?? [],
      preferredEmploymentTypes: body.preferredEmploymentTypes === undefined
        ? current?.preferredEmploymentTypes ?? []
        : normalizedList(body.preferredEmploymentTypes, 'نوع همکاری', EMPLOYMENT_TYPES) as EmploymentType[],
      preferredShifts: body.preferredShifts === undefined
        ? current?.preferredShifts ?? []
        : normalizedList(body.preferredShifts, 'شیفت مطلوب', SHIFT_TYPES) as ShiftType[],
      expectedCompensation: body.expectedCompensation === undefined
        ? current?.expectedCompensation
        : normalizeCompensation(body.expectedCompensation),
      availableFrom: body.availableFrom === undefined ? current?.availableFrom : suppliedAvailableFrom || undefined,
      birthDate: current?.birthDate,
      gender: current?.gender,
      maritalStatus: current?.maritalStatus,
      photoFileId: current?.photoFileId,
      completionPercent: 0,
      updatedAt: now,
    };
    next.completionPercent = completionPercent(next);
    await this.dependencies.profiles.saveCandidateProfile(next);
    return this.read(principal);
  }
}
