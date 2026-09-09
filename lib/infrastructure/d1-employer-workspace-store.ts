import { EMPLOYER_WORKSPACE_SCHEMA_STATEMENTS } from '../../db/schema.js';
import { OperationalError } from '../application/errors.js';
import type {
  EmployerBranchView,
  EmployerJobStatus,
  EmployerJobView,
  EmployerOrganizationSummary,
  EmployerWorkspace,
} from '../contracts/employer-workspace.js';
import type { EmployerWorkspaceRepository } from '../contracts/providers.js';
import { ensureApplicationPersistence } from './d1-application-store.js';
import { ensureJobPersistence } from './d1-job-store.js';

const initializedDatabases = new WeakMap<object, Promise<void>>();

type OrganizationRow = {
  id: string;
  public_name: string;
  verification_status: EmployerOrganizationSummary['verificationStatus'];
  organization_type: EmployerOrganizationSummary['type'];
  introduction: string;
  updated_at: string;
};

type BranchRow = {
  id: string;
  public_name: string;
  city_id: string | null;
  city_name: string;
  district: string;
  address_private: string | null;
  is_primary: number;
  status: EmployerBranchView['status'];
  updated_at: string | null;
};

type JobRow = {
  id: string;
  title: string;
  branch_id: string | null;
  branch_name: string | null;
  city_name: string;
  district: string | null;
  show_approximate_location: number;
  status: EmployerJobStatus;
  applicant_count: number;
  updated_at: string;
};

const STATUS_LABELS: Record<EmployerJobStatus, string> = {
  draft: 'پیش‌نویس',
  published_pending_review: 'در انتظار بررسی',
  active_verified: 'فعال و تأییدشده',
  paused: 'متوقف',
  expired: 'منقضی',
  closed: 'بسته‌شده',
  removed: 'حذف‌شده',
};

function cityIdFromName(cityName: string): string {
  const known: Record<string, string> = {
    'تهران': 'tehran', 'کرج': 'karaj', 'مشهد': 'mashhad', 'رشت': 'rasht', 'قزوین': 'qazvin',
    'شیراز': 'shiraz', 'اصفهان': 'isfahan', 'تبریز': 'tabriz', 'اهواز': 'ahvaz', 'قم': 'qom',
  };
  return known[cityName] ?? cityName.trim().replace(/[\u200c\s]+/g, '-');
}

function mapJob(row: JobRow): EmployerJobView {
  return {
    id: row.id,
    title: row.title,
    branchId: row.branch_id ?? '',
    branchName: row.branch_name ?? 'شعبه ثبت‌نشده',
    cityName: row.city_name,
    district: row.district ?? '',
    showApproximateLocation: row.show_approximate_location === 1,
    status: row.status,
    statusLabel: STATUS_LABELS[row.status],
    applicantCount: Number(row.applicant_count),
    updatedAt: row.updated_at,
  };
}

export async function ensureEmployerWorkspacePersistence(database: D1Database): Promise<void> {
  const key = database as unknown as object;
  const current = initializedDatabases.get(key);
  if (current) return current;
  const initialization = (async () => {
    await ensureJobPersistence(database);
    await ensureApplicationPersistence(database);
    await database.batch(EMPLOYER_WORKSPACE_SCHEMA_STATEMENTS.map((statement) => database.prepare(statement)));
  })();
  initializedDatabases.set(key, initialization);
  try {
    await initialization;
  } catch (error) {
    initializedDatabases.delete(key);
    throw error;
  }
}

export class D1EmployerWorkspaceStore implements EmployerWorkspaceRepository {
  constructor(private readonly database: D1Database) {}

  async countOwnedOrganizations(userId: string): Promise<number> {
    const row = await this.database.prepare(
      `SELECT COUNT(*) AS count FROM app_organization_memberships
       WHERE user_id = ? AND member_role = 'owner' AND member_status IN ('invited', 'active')`,
    ).bind(userId).first<{ count: number }>();
    return Number(row?.count ?? 0);
  }

  async readWorkspace(organizationId: string, now: string): Promise<EmployerWorkspace | null> {
    const [organization, branchResult, jobResult, entitlement, usage] = await Promise.all([
      this.database.prepare(
        `SELECT o.id, o.public_name, o.verification_status, o.updated_at,
                p.organization_type, p.introduction
         FROM public_organizations o
         JOIN public_organization_profiles p ON p.organization_id = o.id
         WHERE o.id = ?`,
      ).bind(organizationId).first<OrganizationRow>(),
      this.database.prepare(
        `SELECT b.id, b.public_name, bp.city_id, b.city_name, b.district,
                bp.address_private, b.is_primary, b.status, bp.updated_at
         FROM public_organization_branches b
         LEFT JOIN organization_branch_private bp ON bp.branch_id = b.id
         WHERE b.organization_id = ?
         ORDER BY b.is_primary DESC, b.public_name ASC`,
      ).bind(organizationId).all<BranchRow>(),
      this.database.prepare(
        `SELECT j.id, j.title, d.branch_id, b.public_name AS branch_name,
                l.city_name, l.district, l.show_approximate_location, j.status,
                COUNT(a.id) AS applicant_count, j.updated_at
         FROM public_jobs j
         JOIN public_job_locations l ON l.id = j.location_id
         LEFT JOIN employer_job_details d ON d.job_id = j.id
         LEFT JOIN public_organization_branches b ON b.id = d.branch_id
         LEFT JOIN applications a ON a.job_id = j.id
         WHERE j.organization_id = ?
         GROUP BY j.id, j.title, d.branch_id, b.public_name, l.city_name, l.district,
                  l.show_approximate_location, j.status, j.updated_at
         ORDER BY j.updated_at DESC`,
      ).bind(organizationId).all<JobRow>(),
      this.database.prepare(
        `SELECT COALESCE(SUM(e.quantity), 0) AS quantity
         FROM organization_entitlements e
         WHERE e.organization_id = ? AND e.entitlement_type = 'active_job_slot'
           AND e.starts_at <= ? AND (e.ends_at IS NULL OR e.ends_at > ?)
           AND NOT EXISTS (
             SELECT 1 FROM organization_entitlement_revocations r WHERE r.entitlement_id = e.id
           )`,
      ).bind(organizationId, now, now).first<{ quantity: number }>(),
      this.database.prepare(
        `SELECT COUNT(*) AS count FROM public_jobs
         WHERE organization_id = ? AND status IN ('published_pending_review', 'active_verified')`,
      ).bind(organizationId).first<{ count: number }>(),
    ]);
    if (!organization) return null;
    const bonusActiveSlots = Number(entitlement?.quantity ?? 0);
    const usedActiveSlots = Number(usage?.count ?? 0);
    return {
      organization: {
        id: organization.id,
        publicName: organization.public_name,
        type: organization.organization_type,
        introduction: organization.introduction,
        verificationStatus: organization.verification_status,
        updatedAt: organization.updated_at,
      },
      branches: (branchResult.results ?? []).map((row) => ({
        id: row.id,
        publicName: row.public_name,
        cityId: row.city_id ?? cityIdFromName(row.city_name),
        cityName: row.city_name,
        district: row.district,
        addressPrivate: row.address_private ?? '',
        isPrimary: row.is_primary === 1,
        status: row.status,
        updatedAt: row.updated_at ?? organization.updated_at,
      })),
      jobs: (jobResult.results ?? []).map(mapJob),
      quota: {
        freeActiveSlots: 1,
        bonusActiveSlots,
        usedActiveSlots,
        availableActiveSlots: Math.max(0, 1 + bonusActiveSlots - usedActiveSlots),
      },
    };
  }

  async findBranchOrganizationId(branchId: string): Promise<string | null> {
    const row = await this.database.prepare(
      `SELECT organization_id FROM public_organization_branches WHERE id = ? AND status = 'active'`,
    ).bind(branchId).first<{ organization_id: string }>();
    return row?.organization_id ?? null;
  }

  async createOrganization(input: Parameters<EmployerWorkspaceRepository['createOrganization']>[0]): Promise<void> {
    try {
      await this.database.batch([
      this.database.prepare(
        `INSERT INTO public_organizations (id, public_name, verification_status, created_at, updated_at)
         VALUES (?, ?, 'pending', ?, ?)`,
      ).bind(input.organizationId, input.body.publicName, input.now, input.now),
      this.database.prepare(
        `INSERT INTO public_organization_profiles (organization_id, organization_type, introduction)
         VALUES (?, ?, ?)`,
      ).bind(input.organizationId, input.body.type, input.body.introduction ?? ''),
      this.database.prepare(
        `INSERT INTO public_organization_branches
          (id, organization_id, public_name, city_name, district, is_primary, status)
         VALUES (?, ?, ?, ?, ?, 1, 'active')`,
      ).bind(
        input.branchId, input.organizationId, input.body.primaryBranch.publicName,
        input.body.primaryBranch.cityName, input.body.primaryBranch.district ?? '',
      ),
      this.database.prepare(
        `INSERT INTO organization_branch_private
          (branch_id, organization_id, city_id, address_private, updated_at)
         VALUES (?, ?, ?, ?, ?)`,
      ).bind(
        input.branchId, input.organizationId, input.body.primaryBranch.cityId,
        input.body.primaryBranch.addressPrivate || null, input.now,
      ),
      this.database.prepare(
        `INSERT INTO app_organization_memberships
          (id, organization_id, user_id, member_role, member_status, invited_at, joined_at)
         VALUES (?, ?, ?, 'owner', 'active', ?, ?)`,
      ).bind(input.membershipId, input.organizationId, input.ownerUserId, input.now, input.now),
      ]);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (message.includes('app_organization_memberships.user_id') || message.includes('uq_app_organization_owner_user')) {
        throw new OperationalError('conflict', 'این حساب از قبل مالک یک مرکز است.');
      }
      throw error;
    }
  }

  async updateOrganization(input: Parameters<EmployerWorkspaceRepository['updateOrganization']>[0]): Promise<boolean> {
    const results = await this.database.batch([
      this.database.prepare(
        `UPDATE public_organizations SET public_name = ?, updated_at = ?
         WHERE id = ? AND updated_at = ?`,
      ).bind(input.body.publicName, input.now, input.organizationId, input.body.expectedUpdatedAt),
      this.database.prepare(
        `UPDATE public_organization_profiles SET organization_type = ?, introduction = ?
         WHERE organization_id = ? AND EXISTS (
           SELECT 1 FROM public_organizations WHERE id = ? AND updated_at = ?
         )`,
      ).bind(input.body.type, input.body.introduction ?? '', input.organizationId, input.organizationId, input.now),
    ]);
    return results[0]?.meta.changes === 1 && results[1]?.meta.changes === 1;
  }

  async createBranch(input: Parameters<EmployerWorkspaceRepository['createBranch']>[0]): Promise<EmployerBranchView> {
    await this.database.batch([
      this.database.prepare(
        `INSERT INTO public_organization_branches
          (id, organization_id, public_name, city_name, district, is_primary, status)
         VALUES (?, ?, ?, ?, ?, 0, 'active')`,
      ).bind(input.branchId, input.organizationId, input.body.publicName, input.body.cityName, input.body.district ?? ''),
      this.database.prepare(
        `INSERT INTO organization_branch_private
          (branch_id, organization_id, city_id, address_private, updated_at)
         VALUES (?, ?, ?, ?, ?)`,
      ).bind(input.branchId, input.organizationId, input.body.cityId, input.body.addressPrivate || null, input.now),
    ]);
    return {
      id: input.branchId,
      publicName: input.body.publicName,
      cityId: input.body.cityId,
      cityName: input.body.cityName,
      district: input.body.district ?? '',
      addressPrivate: input.body.addressPrivate ?? '',
      isPrimary: false,
      status: 'active',
      updatedAt: input.now,
    };
  }

  async createJob(input: Parameters<EmployerWorkspaceRepository['createJob']>[0]): Promise<EmployerJobView> {
    const body = input.body;
    const publishedAt = input.status === 'published_pending_review' ? input.now : null;
    const requirements = [body.degree, body.experience, body.planStatus, body.requiresLocationLicense ? `مجوز ${body.licenseArea}` : ''].filter(Boolean);
    const schedule = { detailed: body.detailedSchedule, weekdays: body.weekdays, startTime: body.startTime, endTime: body.endTime };
    const specialConditions = body.specialConditionsEnabled
      ? { genderPreference: body.genderPreference, agePreference: body.agePreference, reason: body.specialConditionsReason }
      : {};
    const compensation = {
      basis: body.compensationBasis,
      minimum: body.minimumCompensation,
      maximum: body.maximumCompensation,
      percentage: body.percentage,
      settlementPeriod: body.settlementPeriod,
      display: body.compensationLabel,
    };
    const statements = [
      this.database.prepare(
        `INSERT INTO public_job_locations
          (id, organization_id, city_id, city_name, district, show_approximate_location, public_latitude, public_longitude)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      ).bind(
        input.locationId, input.organizationId, cityIdFromName(body.city), body.city, body.district || null,
        body.showApproximateLocation ? 1 : 0,
        body.showApproximateLocation ? body.publicLatitude : null,
        body.showApproximateLocation ? body.publicLongitude : null,
      ),
      this.database.prepare(
        `INSERT INTO public_jobs
          (id, organization_id, location_id, title, category, schedule_text, salary_text,
           available_from_text, description, requirements_json, status, published_at, expires_at, created_at, updated_at)
         SELECT ?, ?, ?, ?, ?, ?, ?, 'در اولین فرصت', ?, ?, ?, ?, ?, ?, ?
         WHERE ? = 'draft' OR (
           SELECT COUNT(*) FROM public_jobs
           WHERE organization_id = ? AND status IN ('published_pending_review', 'active_verified')
         ) < 1 + COALESCE((
           SELECT SUM(e.quantity) FROM organization_entitlements e
           WHERE e.organization_id = ? AND e.entitlement_type = 'active_job_slot'
             AND e.starts_at <= ? AND (e.ends_at IS NULL OR e.ends_at > ?)
             AND NOT EXISTS (
               SELECT 1 FROM organization_entitlement_revocations r WHERE r.entitlement_id = e.id
             )
         ), 0)`,
      ).bind(
        input.jobId, input.organizationId, input.locationId, body.title, body.primaryOccupation,
        `${body.employmentType} · ${body.shift}`, body.compensationLabel,
        body.responsibilities || 'پیش‌نویس آگهی در حال تکمیل است.', JSON.stringify(requirements), input.status,
        publishedAt, input.expiresAt ?? null, input.now, input.now,
        input.status, input.organizationId, input.organizationId, input.now, input.now,
      ),
      this.database.prepare(
        `INSERT INTO employer_job_details
          (job_id, created_by_user_id, branch_id, primary_occupation, alternative_occupations_json,
           specialty, service_line, professional_role, workplace_type, employment_type, shift_text,
           schedule_json, openings, degree, experience, plan_status, requires_location_license,
           license_area, skills_json, responsibilities, special_conditions_json, compensation_json,
           benefits_json, resume_required, credential_required, private_address_snapshot, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).bind(
        input.jobId, input.creatorUserId, body.branchId, body.primaryOccupation, JSON.stringify(body.alternativeOccupations),
        body.specialty || null, body.serviceLine || null, body.professionalRole || null, body.workplaceType,
        body.employmentType, body.shift, JSON.stringify(schedule), body.openings, body.degree || null,
        body.experience || null, body.planStatus || null, body.requiresLocationLicense ? 1 : 0,
        body.licenseArea || null, JSON.stringify(body.skills.split(/[،,]/).map((item) => item.trim()).filter(Boolean)),
        body.responsibilities || '', JSON.stringify(specialConditions), JSON.stringify(compensation),
        JSON.stringify(body.benefits), body.resumeRequired ? 1 : 0, body.credentialRequired ? 1 : 0,
        body.privateAddress || null, input.now,
      ),
      ...body.questions.map((question, index) => this.database.prepare(
        `INSERT INTO job_questions
          (id, job_id, prompt, question_type, is_required, position, options_json, condition_json)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      ).bind(
        input.questionIds[index], input.jobId, question.prompt, question.type, question.required ? 1 : 0, index,
        question.options ? JSON.stringify(question.options) : null,
        question.condition ? JSON.stringify({
          questionId: input.questionIds[question.condition.questionIndex],
          operator: question.condition.operator,
          value: question.condition.value,
        }) : null,
      )),
    ];
    try {
      await this.database.batch(statements);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (message.includes('FOREIGN KEY') || message.includes('constraint')) {
        throw new OperationalError('conflict', 'سهمیه یا اطلاعات مرجع آگهی تغییر کرده است.');
      }
      throw error;
    }
    const workspace = await this.readWorkspace(input.organizationId, input.now);
    const created = workspace?.jobs.find((job) => job.id === input.jobId);
    if (!created) throw new OperationalError('provider_unavailable', 'آگهی ذخیره شد اما خواندن آن ممکن نشد.');
    return created;
  }

  async transitionJob(input: Parameters<EmployerWorkspaceRepository['transitionJob']>[0]): Promise<boolean> {
    const placeholders = input.fromStatuses.map(() => '?').join(', ');
    const quotaGuard = input.status === 'published_pending_review'
      ? `AND (
          SELECT COUNT(*) FROM public_jobs
          WHERE organization_id = ? AND id <> ? AND status IN ('published_pending_review', 'active_verified')
        ) < 1 + COALESCE((
          SELECT SUM(e.quantity) FROM organization_entitlements e
          WHERE e.organization_id = ? AND e.entitlement_type = 'active_job_slot'
            AND e.starts_at <= ? AND (e.ends_at IS NULL OR e.ends_at > ?)
            AND NOT EXISTS (
              SELECT 1 FROM organization_entitlement_revocations r WHERE r.entitlement_id = e.id
            )
        ), 0)`
      : '';
    const values: unknown[] = [
      input.status,
      input.status === 'published_pending_review' ? input.now : null,
      input.expiresAt ?? null,
      input.now,
      input.jobId,
      input.organizationId,
      input.expectedUpdatedAt,
      ...input.fromStatuses,
    ];
    if (input.status === 'published_pending_review') values.push(input.organizationId, input.jobId, input.organizationId, input.now, input.now);
    const result = await this.database.prepare(
      `UPDATE public_jobs
       SET status = ?, published_at = COALESCE(?, published_at), expires_at = COALESCE(?, expires_at), updated_at = ?
       WHERE id = ? AND organization_id = ? AND updated_at = ? AND status IN (${placeholders}) ${quotaGuard}`,
    ).bind(...values).run();
    return result.meta.changes === 1;
  }
}
