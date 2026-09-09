import { APPLICATION_SCHEMA_STATEMENTS } from '../../db/schema.js';
import type {
  ApplicationRepository,
  ApplicationSubmissionReader,
  ApplicationWorkflowItem,
  ApplicationWorkflowRepository,
  CandidateProfileRepository,
  PrivateUploadTicket,
  PrivateFileRepository,
  ResumeUploadRepository,
} from '../contracts/providers.js';
import type {
  AccountRole,
  AccountStatus,
  Application,
  ApplicationAnswer,
  ApplicationStatus,
  CandidateProfile,
  CandidateProfileSnapshot,
  CompensationTerms,
  EducationRecord,
  EmploymentType,
  JobQuestion,
  JobQuestionCondition,
  JobQuestionType,
  JobStatus,
  PrivateFile,
  PrivateFilePurpose,
  ResumeVersion,
  ShiftType,
  StatusEvent,
  User,
  WorkExperience,
} from '../domain/model.js';
import { OperationalError } from '../application/errors.js';

const initializedDatabases = new WeakMap<object, Promise<void>>();

type UserRow = {
  id: string;
  mobile_e164: string;
  account_status: string;
  account_roles_json: string;
  created_at: string;
  updated_at: string;
  deletion_requested_at: string | null;
};

type CandidateProfileRow = {
  id: string;
  user_id: string;
  display_name: string | null;
  occupation_id: string;
  specialty_ids_json: string;
  service_line_ids_json: string;
  preferred_city_ids_json: string;
  education_json: string;
  work_experience_json: string;
  skills_json: string;
  preferred_employment_types_json: string;
  preferred_shifts_json: string;
  expected_compensation_json: string | null;
  available_from: string | null;
  birth_date: string | null;
  gender: CandidateProfile['gender'] | null;
  marital_status: CandidateProfile['maritalStatus'] | null;
  photo_file_id: string | null;
  completion_percent: number;
  updated_at: string;
};

type ResumeVersionRow = {
  id: string;
  candidate_profile_id: string;
  file_id: string;
  original_filename: string;
  created_at: string;
  is_current: number;
};

type PrivateFileRow = {
  id: string;
  owner_user_id: string;
  purpose: string;
  object_key: string;
  original_filename: string;
  content_type: string;
  size_bytes: number;
  sha256: string;
  scan_status: string;
  created_at: string;
  deleted_at: string | null;
};

type PrivateUploadTicketRow = {
  id: string;
  file_id: string;
  owner_user_id: string;
  token_hash: string;
  created_at: string;
  expires_at: string;
  consumed_at: string | null;
};

type EligibleJobRow = { id: string; status: JobStatus; expires_at: string | null };

type JobQuestionRow = {
  id: string;
  job_id: string;
  prompt: string;
  question_type: JobQuestionType;
  is_required: number;
  position: number;
  options_json: string | null;
  condition_json: string | null;
};

type ApplicationRow = {
  id: string;
  job_id: string;
  candidate_user_id: string;
  resume_version_id: string;
  profile_snapshot_json: string;
  status: ApplicationStatus;
  hiring_confirmation: Application['hiringConfirmation'];
  submitted_at: string;
  updated_at: string;
  withdrawn_at: string | null;
};

type ApplicationWorkflowRow = ApplicationRow & {
  job_title: string;
  organization_id: string;
  organization_name: string;
  city_name: string;
};

type StatusEventRow = {
  id: string;
  application_id: string;
  from_status: ApplicationStatus | null;
  to_status: ApplicationStatus;
  actor_user_id: string;
  actor_role: StatusEvent['actorRole'];
  reason: string | null;
  created_at: string;
};

function parseJson<T>(value: string, label: string): T {
  try {
    return JSON.parse(value) as T;
  } catch {
    throw new Error(`Malformed persisted JSON in ${label}.`);
  }
}

function optional<T>(value: T | null): T | undefined {
  return value === null ? undefined : value;
}

function mapUser(row: UserRow): User {
  return {
    id: row.id,
    mobileE164: row.mobile_e164,
    status: row.account_status as AccountStatus,
    accountRoles: parseJson<AccountRole[]>(row.account_roles_json, 'app_users.account_roles_json'),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    deletionRequestedAt: optional(row.deletion_requested_at),
  };
}

function mapCandidateProfile(row: CandidateProfileRow): CandidateProfile {
  return {
    id: row.id,
    userId: row.user_id,
    displayName: optional(row.display_name),
    occupationId: row.occupation_id,
    specialtyIds: parseJson<string[]>(row.specialty_ids_json, 'candidate_profiles.specialty_ids_json'),
    serviceLineIds: parseJson<string[]>(row.service_line_ids_json, 'candidate_profiles.service_line_ids_json'),
    preferredCityIds: parseJson<string[]>(row.preferred_city_ids_json, 'candidate_profiles.preferred_city_ids_json'),
    education: parseJson<EducationRecord[]>(row.education_json, 'candidate_profiles.education_json'),
    workExperience: parseJson<WorkExperience[]>(row.work_experience_json, 'candidate_profiles.work_experience_json'),
    skills: parseJson<string[]>(row.skills_json, 'candidate_profiles.skills_json'),
    preferredEmploymentTypes: parseJson<EmploymentType[]>(row.preferred_employment_types_json, 'candidate_profiles.preferred_employment_types_json'),
    preferredShifts: parseJson<ShiftType[]>(row.preferred_shifts_json, 'candidate_profiles.preferred_shifts_json'),
    expectedCompensation: row.expected_compensation_json
      ? parseJson<CompensationTerms>(row.expected_compensation_json, 'candidate_profiles.expected_compensation_json')
      : undefined,
    availableFrom: optional(row.available_from),
    birthDate: optional(row.birth_date),
    gender: optional(row.gender),
    maritalStatus: optional(row.marital_status),
    photoFileId: optional(row.photo_file_id),
    completionPercent: row.completion_percent,
    updatedAt: row.updated_at,
  };
}

function mapResumeVersion(row: ResumeVersionRow): ResumeVersion {
  return {
    id: row.id,
    candidateProfileId: row.candidate_profile_id,
    fileId: row.file_id,
    originalFilename: row.original_filename,
    createdAt: row.created_at,
    isCurrent: row.is_current === 1,
  };
}

function mapPrivateFile(row: PrivateFileRow): PrivateFile {
  return {
    id: row.id,
    ownerUserId: row.owner_user_id,
    purpose: row.purpose as PrivateFilePurpose,
    objectKey: row.object_key,
    originalFilename: row.original_filename,
    contentType: row.content_type,
    sizeBytes: row.size_bytes,
    sha256: row.sha256,
    scanStatus: row.scan_status as PrivateFile['scanStatus'],
    createdAt: row.created_at,
    deletedAt: optional(row.deleted_at),
  };
}

function mapPrivateUploadTicket(row: PrivateUploadTicketRow): PrivateUploadTicket {
  return {
    id: row.id,
    fileId: row.file_id,
    ownerUserId: row.owner_user_id,
    tokenHash: row.token_hash,
    createdAt: row.created_at,
    expiresAt: row.expires_at,
    consumedAt: optional(row.consumed_at),
  };
}

function mapJobQuestion(row: JobQuestionRow): JobQuestion {
  return {
    id: row.id,
    jobId: row.job_id,
    prompt: row.prompt,
    type: row.question_type,
    required: row.is_required === 1,
    position: row.position,
    options: row.options_json ? parseJson<string[]>(row.options_json, 'job_questions.options_json') : undefined,
    condition: row.condition_json
      ? parseJson<JobQuestionCondition>(row.condition_json, 'job_questions.condition_json')
      : undefined,
  };
}

function mapApplication(row: ApplicationRow): Application {
  return {
    id: row.id,
    jobId: row.job_id,
    candidateUserId: row.candidate_user_id,
    resumeVersionId: row.resume_version_id,
    profileSnapshot: parseJson<CandidateProfileSnapshot>(row.profile_snapshot_json, 'applications.profile_snapshot_json'),
    status: row.status,
    hiringConfirmation: row.hiring_confirmation,
    submittedAt: row.submitted_at,
    updatedAt: row.updated_at,
    ...(row.withdrawn_at ? { withdrawnAt: row.withdrawn_at } : {}),
  };
}

function mapStatusEvent(row: StatusEventRow): StatusEvent {
  return {
    id: row.id,
    applicationId: row.application_id,
    fromStatus: optional(row.from_status),
    toStatus: row.to_status,
    actorUserId: row.actor_user_id,
    actorRole: row.actor_role,
    reason: optional(row.reason),
    createdAt: row.created_at,
  };
}

function mapWorkflowItem(row: ApplicationWorkflowRow, statusHistory: StatusEvent[]): ApplicationWorkflowItem {
  return {
    application: mapApplication(row),
    job: {
      id: row.job_id,
      organizationId: row.organization_id,
      title: row.job_title,
      organizationName: row.organization_name,
      cityName: row.city_name,
    },
    statusHistory,
  };
}

function isDuplicateApplicationError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  return message.includes('applications.job_id') && message.includes('applications.candidate_user_id');
}

export async function ensureApplicationPersistence(database: D1Database): Promise<void> {
  const key = database as unknown as object;
  const current = initializedDatabases.get(key);
  if (current) return current;
  const initialization = database
    .batch(APPLICATION_SCHEMA_STATEMENTS.map((statement) => database.prepare(statement)))
    .then(() => undefined);
  initializedDatabases.set(key, initialization);
  try {
    await initialization;
  } catch (error) {
    initializedDatabases.delete(key);
    throw error;
  }
}

export class D1ApplicationStore implements ApplicationSubmissionReader, ApplicationRepository, ApplicationWorkflowRepository, CandidateProfileRepository, PrivateFileRepository, ResumeUploadRepository {
  constructor(private readonly database: D1Database) {}

  async findUserById(userId: string): Promise<User | null> {
    const row = await this.database.prepare(
      `SELECT id, mobile_e164, account_status, account_roles_json, created_at, updated_at, deletion_requested_at
       FROM app_users WHERE id = ?`,
    ).bind(userId).first<UserRow>();
    return row ? mapUser(row) : null;
  }

  async findCandidateProfileByUserId(userId: string): Promise<CandidateProfile | null> {
    const row = await this.database.prepare(
      `SELECT id, user_id, display_name, occupation_id, specialty_ids_json, service_line_ids_json, preferred_city_ids_json,
              education_json, work_experience_json, skills_json, preferred_employment_types_json,
              preferred_shifts_json, expected_compensation_json, available_from, birth_date, gender,
              marital_status, photo_file_id, completion_percent, updated_at
       FROM candidate_profiles WHERE user_id = ?`,
    ).bind(userId).first<CandidateProfileRow>();
    return row ? mapCandidateProfile(row) : null;
  }

  async findResumeVersionById(resumeVersionId: string): Promise<ResumeVersion | null> {
    const row = await this.database.prepare(
      `SELECT id, candidate_profile_id, file_id, original_filename, created_at, is_current
       FROM resume_versions WHERE id = ?`,
    ).bind(resumeVersionId).first<ResumeVersionRow>();
    return row ? mapResumeVersion(row) : null;
  }

  async findCurrentResumeVersion(candidateProfileId: string): Promise<ResumeVersion | null> {
    const row = await this.database.prepare(
      `SELECT id, candidate_profile_id, file_id, original_filename, created_at, is_current
       FROM resume_versions WHERE candidate_profile_id = ? AND is_current = 1`,
    ).bind(candidateProfileId).first<ResumeVersionRow>();
    return row ? mapResumeVersion(row) : null;
  }

  async saveCandidateProfile(profile: CandidateProfile): Promise<void> {
    await this.database.prepare(
      `INSERT INTO candidate_profiles
        (id, user_id, display_name, occupation_id, specialty_ids_json, service_line_ids_json,
         preferred_city_ids_json, education_json, work_experience_json, skills_json,
         preferred_employment_types_json, preferred_shifts_json, expected_compensation_json,
         available_from, birth_date, gender, marital_status, photo_file_id, completion_percent, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(user_id) DO UPDATE SET
         display_name = excluded.display_name,
         occupation_id = excluded.occupation_id,
         specialty_ids_json = excluded.specialty_ids_json,
         service_line_ids_json = excluded.service_line_ids_json,
         preferred_city_ids_json = excluded.preferred_city_ids_json,
         education_json = excluded.education_json,
         work_experience_json = excluded.work_experience_json,
         skills_json = excluded.skills_json,
         preferred_employment_types_json = excluded.preferred_employment_types_json,
         preferred_shifts_json = excluded.preferred_shifts_json,
         expected_compensation_json = excluded.expected_compensation_json,
         available_from = excluded.available_from,
         birth_date = excluded.birth_date,
         gender = excluded.gender,
         marital_status = excluded.marital_status,
         photo_file_id = excluded.photo_file_id,
         completion_percent = excluded.completion_percent,
         updated_at = excluded.updated_at`,
    ).bind(
      profile.id,
      profile.userId,
      profile.displayName ?? null,
      profile.occupationId,
      JSON.stringify(profile.specialtyIds),
      JSON.stringify(profile.serviceLineIds),
      JSON.stringify(profile.preferredCityIds),
      JSON.stringify(profile.education),
      JSON.stringify(profile.workExperience),
      JSON.stringify(profile.skills),
      JSON.stringify(profile.preferredEmploymentTypes),
      JSON.stringify(profile.preferredShifts),
      profile.expectedCompensation ? JSON.stringify(profile.expectedCompensation) : null,
      profile.availableFrom ?? null,
      profile.birthDate ?? null,
      profile.gender ?? null,
      profile.maritalStatus ?? null,
      profile.photoFileId ?? null,
      profile.completionPercent,
      profile.updatedAt,
    ).run();
  }

  async findJobById(jobId: string): Promise<{ id: string; status: JobStatus; expiresAt?: string } | null> {
    const row = await this.database.prepare(
      `SELECT id, status, expires_at FROM public_jobs WHERE id = ?`,
    ).bind(jobId).first<EligibleJobRow>();
    return row ? { id: row.id, status: row.status, expiresAt: optional(row.expires_at) } : null;
  }

  async listJobQuestions(jobId: string): Promise<JobQuestion[]> {
    const result = await this.database.prepare(
      `SELECT id, job_id, prompt, question_type, is_required, position, options_json, condition_json
       FROM job_questions WHERE job_id = ? ORDER BY position`,
    ).bind(jobId).all<JobQuestionRow>();
    return (result.results ?? []).map(mapJobQuestion);
  }

  async findById(id: string): Promise<PrivateFile | null> {
    const row = await this.database.prepare(
      `SELECT id, owner_user_id, purpose, object_key, original_filename, content_type, size_bytes,
              sha256, scan_status, created_at, deleted_at
       FROM private_files WHERE id = ?`,
    ).bind(id).first<PrivateFileRow>();
    return row ? mapPrivateFile(row) : null;
  }

  async create(file: PrivateFile): Promise<void> {
    await this.database.prepare(
      `INSERT INTO private_files
        (id, owner_user_id, purpose, object_key, original_filename, content_type, size_bytes, sha256,
         scan_status, created_at, deleted_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).bind(
      file.id,
      file.ownerUserId,
      file.purpose,
      file.objectKey,
      file.originalFilename,
      file.contentType,
      file.sizeBytes,
      file.sha256,
      file.scanStatus,
      file.createdAt,
      file.deletedAt ?? null,
    ).run();
  }

  async updateScanStatus(id: string, status: PrivateFile['scanStatus'], scannerReference?: string): Promise<void> {
    const result = await this.database.prepare(
      `UPDATE private_files SET scan_status = ?, scanner_reference = ? WHERE id = ? AND deleted_at IS NULL`,
    ).bind(status, scannerReference ?? null, id).run();
    if (result.meta.changes === 0) throw new OperationalError('not_found', 'فایل خصوصی پیدا نشد.');
  }

  async countActiveUploadTickets(ownerUserId: string, now: string): Promise<number> {
    const row = await this.database.prepare(
      `SELECT COUNT(*) AS count FROM private_upload_tickets
       WHERE owner_user_id = ? AND consumed_at IS NULL AND expires_at > ?`,
    ).bind(ownerUserId, now).first<{ count: number }>();
    return Number(row?.count ?? 0);
  }

  async createUploadTicket(input: { file: PrivateFile; ticket: PrivateUploadTicket }): Promise<void> {
    const { file, ticket } = input;
    const insertFile = this.database.prepare(
      `INSERT INTO private_files
        (id, owner_user_id, purpose, object_key, original_filename, content_type, size_bytes, sha256,
         scan_status, created_at, deleted_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).bind(
      file.id,
      file.ownerUserId,
      file.purpose,
      file.objectKey,
      file.originalFilename,
      file.contentType,
      file.sizeBytes,
      file.sha256,
      file.scanStatus,
      file.createdAt,
      file.deletedAt ?? null,
    );
    const insertTicket = this.database.prepare(
      `INSERT INTO private_upload_tickets
        (id, file_id, owner_user_id, token_hash, created_at, expires_at, consumed_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    ).bind(
      ticket.id,
      ticket.fileId,
      ticket.ownerUserId,
      ticket.tokenHash,
      ticket.createdAt,
      ticket.expiresAt,
      ticket.consumedAt ?? null,
    );
    await this.database.batch([insertFile, insertTicket]);
  }

  async findUploadTicketByTokenHash(tokenHash: string): Promise<PrivateUploadTicket | null> {
    const row = await this.database.prepare(
      `SELECT id, file_id, owner_user_id, token_hash, created_at, expires_at, consumed_at
       FROM private_upload_tickets WHERE token_hash = ?`,
    ).bind(tokenHash).first<PrivateUploadTicketRow>();
    return row ? mapPrivateUploadTicket(row) : null;
  }

  async claimUploadTicket(ticketId: string, claimedAt: string): Promise<boolean> {
    const result = await this.database.prepare(
      `UPDATE private_upload_tickets SET consumed_at = ?
       WHERE id = ? AND consumed_at IS NULL AND expires_at > ?`,
    ).bind(claimedAt, ticketId, claimedAt).run();
    return result.meta.changes === 1;
  }

  async createCurrentResumeVersion(version: ResumeVersion): Promise<void> {
    const clearCurrent = this.database.prepare(
      `UPDATE resume_versions SET is_current = 0
       WHERE candidate_profile_id = ? AND is_current = 1`,
    ).bind(version.candidateProfileId);
    const insertVersion = this.database.prepare(
      `INSERT INTO resume_versions (id, candidate_profile_id, file_id, original_filename, created_at, is_current)
       VALUES (?, ?, ?, ?, ?, 1)`,
    ).bind(version.id, version.candidateProfileId, version.fileId, version.originalFilename, version.createdAt);
    await this.database.batch([clearCurrent, insertVersion]);
  }

  async findByJobAndCandidate(jobId: string, candidateUserId: string): Promise<Application | null> {
    const row = await this.database.prepare(
      `SELECT id, job_id, candidate_user_id, resume_version_id, profile_snapshot_json, status,
              hiring_confirmation, submitted_at, updated_at, withdrawn_at
       FROM applications WHERE job_id = ? AND candidate_user_id = ?`,
    ).bind(jobId, candidateUserId).first<ApplicationRow>();
    return row ? mapApplication(row) : null;
  }

  async findJobOrganizationId(jobId: string): Promise<string | null> {
    const row = await this.database.prepare(
      `SELECT organization_id FROM public_jobs WHERE id = ?`,
    ).bind(jobId).first<{ organization_id: string }>();
    return row?.organization_id ?? null;
  }

  async listForCandidate(candidateUserId: string): Promise<ApplicationWorkflowItem[]> {
    const result = await this.database.prepare(
      `${this.workflowSelect()}
       WHERE a.candidate_user_id = ?
       ORDER BY a.updated_at DESC, a.id
       LIMIT 100`,
    ).bind(candidateUserId).all<ApplicationWorkflowRow>();
    return this.hydrateWorkflowItems(result.results ?? []);
  }

  async listForJob(jobId: string): Promise<ApplicationWorkflowItem[]> {
    const result = await this.database.prepare(
      `${this.workflowSelect()}
       WHERE a.job_id = ?
       ORDER BY a.submitted_at DESC, a.id
       LIMIT 100`,
    ).bind(jobId).all<ApplicationWorkflowRow>();
    return this.hydrateWorkflowItems(result.results ?? []);
  }

  async findWorkflowItemById(applicationId: string): Promise<ApplicationWorkflowItem | null> {
    const row = await this.database.prepare(
      `${this.workflowSelect()} WHERE a.id = ?`,
    ).bind(applicationId).first<ApplicationWorkflowRow>();
    if (!row) return null;
    return (await this.hydrateWorkflowItems([row]))[0] ?? null;
  }

  async transitionApplication(input: {
    applicationId: string;
    expectedStatus: ApplicationStatus;
    expectedUpdatedAt: string;
    nextStatus: ApplicationStatus;
    hiringConfirmation: Application['hiringConfirmation'];
    updatedAt: string;
    withdrawnAt?: string;
    statusEvent: StatusEvent;
  }): Promise<void> {
    const updateApplication = this.database.prepare(
      `UPDATE applications
       SET status = ?, hiring_confirmation = ?, updated_at = ?, withdrawn_at = ?
       WHERE id = ? AND status = ? AND updated_at = ?`,
    ).bind(
      input.nextStatus,
      input.hiringConfirmation,
      input.updatedAt,
      input.withdrawnAt ?? null,
      input.applicationId,
      input.expectedStatus,
      input.expectedUpdatedAt,
    );
    const insertStatusEvent = this.database.prepare(
      `INSERT INTO application_status_events
        (id, application_id, from_status, to_status, actor_user_id, actor_role, reason, created_at)
       SELECT ?, ?, ?, ?, ?, ?, ?, ?
       WHERE EXISTS (
         SELECT 1 FROM applications
         WHERE id = ? AND status = ? AND updated_at = ?
       )`,
    ).bind(
      input.statusEvent.id,
      input.statusEvent.applicationId,
      input.statusEvent.fromStatus ?? null,
      input.statusEvent.toStatus,
      input.statusEvent.actorUserId,
      input.statusEvent.actorRole,
      input.statusEvent.reason ?? null,
      input.statusEvent.createdAt,
      input.applicationId,
      input.nextStatus,
      input.updatedAt,
    );
    const results = await this.database.batch([updateApplication, insertStatusEvent]);
    if (results[0]?.meta.changes !== 1 || results[1]?.meta.changes !== 1) {
      throw new OperationalError('conflict', 'درخواست هم‌زمان تغییر کرده است؛ وضعیت تازه را دوباره دریافت کنید.');
    }
  }

  async updateHiringConfirmation(input: {
    applicationId: string;
    expectedUpdatedAt: string;
    nextConfirmation: 'confirmed' | 'declined';
    updatedAt: string;
    statusEvent: StatusEvent;
  }): Promise<void> {
    const updateApplication = this.database.prepare(
      `UPDATE applications
       SET hiring_confirmation = ?, updated_at = ?
       WHERE id = ? AND status = 'selected' AND hiring_confirmation = 'pending_candidate' AND updated_at = ?`,
    ).bind(input.nextConfirmation, input.updatedAt, input.applicationId, input.expectedUpdatedAt);
    const insertStatusEvent = this.database.prepare(
      `INSERT INTO application_status_events
        (id, application_id, from_status, to_status, actor_user_id, actor_role, reason, created_at)
       SELECT ?, ?, ?, ?, ?, ?, ?, ?
       WHERE EXISTS (
         SELECT 1 FROM applications
         WHERE id = ? AND status = 'selected' AND hiring_confirmation = ? AND updated_at = ?
       )`,
    ).bind(
      input.statusEvent.id,
      input.statusEvent.applicationId,
      input.statusEvent.fromStatus ?? null,
      input.statusEvent.toStatus,
      input.statusEvent.actorUserId,
      input.statusEvent.actorRole,
      input.statusEvent.reason ?? null,
      input.statusEvent.createdAt,
      input.applicationId,
      input.nextConfirmation,
      input.updatedAt,
    );
    const results = await this.database.batch([updateApplication, insertStatusEvent]);
    if (results[0]?.meta.changes !== 1 || results[1]?.meta.changes !== 1) {
      throw new OperationalError('conflict', 'نتیجه استخدام هم‌زمان تغییر کرده است؛ وضعیت تازه را دوباره دریافت کنید.');
    }
  }

  async createSubmission(input: {
    application: Application;
    answers: ApplicationAnswer[];
    initialStatusEvent: StatusEvent;
  }): Promise<void> {
    const { application, answers, initialStatusEvent } = input;
    const insertApplication = this.database.prepare(
      `INSERT INTO applications
        (id, job_id, candidate_user_id, resume_version_id, profile_snapshot_json, status,
         hiring_confirmation, submitted_at, updated_at, withdrawn_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).bind(
      application.id,
      application.jobId,
      application.candidateUserId,
      application.resumeVersionId,
      JSON.stringify(application.profileSnapshot),
      application.status,
      application.hiringConfirmation,
      application.submittedAt,
      application.updatedAt,
      application.withdrawnAt ?? null,
    );
    const insertAnswers = answers.map((answer) => this.database.prepare(
      `INSERT INTO application_answers (id, application_id, question_id, value_json, file_id)
       VALUES (?, ?, ?, ?, ?)`,
    ).bind(answer.id, answer.applicationId, answer.questionId, JSON.stringify(answer.value), answer.fileId ?? null));
    const insertStatusEvent = this.database.prepare(
      `INSERT INTO application_status_events
        (id, application_id, from_status, to_status, actor_user_id, actor_role, reason, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    ).bind(
      initialStatusEvent.id,
      initialStatusEvent.applicationId,
      initialStatusEvent.fromStatus ?? null,
      initialStatusEvent.toStatus,
      initialStatusEvent.actorUserId,
      initialStatusEvent.actorRole,
      initialStatusEvent.reason ?? null,
      initialStatusEvent.createdAt,
    );

    try {
      await this.database.batch([insertApplication, ...insertAnswers, insertStatusEvent]);
    } catch (error) {
      if (isDuplicateApplicationError(error)) {
        throw new OperationalError('conflict', 'برای این فرصت قبلاً درخواست ثبت شده است.');
      }
      throw error;
    }
  }

  private workflowSelect(): string {
    return `SELECT a.id, a.job_id, a.candidate_user_id, a.resume_version_id, a.profile_snapshot_json,
                   a.status, a.hiring_confirmation, a.submitted_at, a.updated_at, a.withdrawn_at,
                   j.title AS job_title, j.organization_id, o.public_name AS organization_name,
                   l.city_name
            FROM applications a
            INNER JOIN public_jobs j ON j.id = a.job_id
            INNER JOIN public_organizations o ON o.id = j.organization_id
            INNER JOIN public_job_locations l ON l.id = j.location_id`;
  }

  private async hydrateWorkflowItems(rows: ApplicationWorkflowRow[]): Promise<ApplicationWorkflowItem[]> {
    if (rows.length === 0) return [];
    const placeholders = rows.map(() => '?').join(', ');
    const result = await this.database.prepare(
      `SELECT id, application_id, from_status, to_status, actor_user_id, actor_role, reason, created_at
       FROM application_status_events
       WHERE application_id IN (${placeholders})
       ORDER BY created_at, id`,
    ).bind(...rows.map((row) => row.id)).all<StatusEventRow>();
    const historyByApplication = new Map<string, StatusEvent[]>();
    for (const eventRow of result.results ?? []) {
      const history = historyByApplication.get(eventRow.application_id) ?? [];
      history.push(mapStatusEvent(eventRow));
      historyByApplication.set(eventRow.application_id, history);
    }
    return rows.map((row) => mapWorkflowItem(row, historyByApplication.get(row.id) ?? []));
  }
}
