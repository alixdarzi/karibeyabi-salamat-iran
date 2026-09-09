import type { CreateApplicationBody } from '../contracts/api-v1.js';
import type {
  ApplicationRepository,
  ApplicationSubmissionReader,
  EntityIdProvider,
  PrivateFileRepository,
} from '../contracts/providers.js';
import { canEnterPortal, type AuthenticatedPrincipal } from '../domain/access-control.js';
import type {
  Application,
  ApplicationAnswer,
  CandidateProfile,
  CandidateProfileSnapshot,
  JobQuestion,
  PrivateFile,
  StatusEvent,
} from '../domain/model.js';
import { OperationalError } from './errors.js';
import { questionConditionMatches } from './application-questionnaire.js';

export interface SubmitApplicationInput extends CreateApplicationBody {
  principal: AuthenticatedPrincipal;
  jobId: string;
  now: string;
}

export interface ApplicationSubmissionDependencies {
  reader: ApplicationSubmissionReader;
  applications: ApplicationRepository;
  privateFiles: PrivateFileRepository;
  ids: EntityIdProvider;
}

function isNonEmpty(value: CreateApplicationBody['answers'][number]['value']): boolean {
  if (typeof value === 'string') return value.trim().length > 0;
  if (Array.isArray(value)) return value.length > 0;
  if (typeof value === 'number') return Number.isFinite(value);
  return typeof value === 'boolean';
}

function validateAnswerType(question: JobQuestion, value: CreateApplicationBody['answers'][number]['value']): void {
  const invalid = () => new OperationalError('validation_error', `پاسخ سؤال «${question.prompt}» با نوع سؤال سازگار نیست.`);
  if (question.type === 'number' && (typeof value !== 'number' || !Number.isFinite(value))) throw invalid();
  if (question.type === 'boolean' && typeof value !== 'boolean') throw invalid();
  if (['short_text', 'long_text', 'date'].includes(question.type) && typeof value !== 'string') throw invalid();
  if (question.type === 'single_choice' && (typeof value !== 'string' || !question.options?.includes(value))) throw invalid();
  if (question.type === 'multiple_choice' && (!Array.isArray(value) || value.some((item) => !question.options?.includes(item)))) throw invalid();
}

function assertOwnedCleanFile(file: PrivateFile | null, ownerUserId: string, purpose: 'resume' | 'application_answer'): asserts file is PrivateFile {
  if (!file || file.ownerUserId !== ownerUserId || file.purpose !== purpose) {
    throw new OperationalError('forbidden', 'فایل انتخاب‌شده متعلق به این حساب و این کاربرد نیست.');
  }
  if (file.deletedAt || file.scanStatus !== 'clean') {
    throw new OperationalError('file_rejected', 'فایل انتخاب‌شده هنوز امن و قابل استفاده تأیید نشده است.');
  }
}

function snapshotProfile(profile: CandidateProfile, mobileE164: string, capturedAt: string): CandidateProfileSnapshot {
  return {
    displayName: profile.displayName,
    mobileE164,
    occupationId: profile.occupationId,
    specialtyIds: [...profile.specialtyIds],
    serviceLineIds: [...profile.serviceLineIds],
    preferredCityIds: [...profile.preferredCityIds],
    education: profile.education.map((item) => ({ ...item })),
    workExperience: profile.workExperience.map((item) => ({ ...item })),
    skills: [...profile.skills],
    preferredEmploymentTypes: [...profile.preferredEmploymentTypes],
    preferredShifts: [...profile.preferredShifts],
    expectedCompensation: profile.expectedCompensation ? { ...profile.expectedCompensation } : undefined,
    availableFrom: profile.availableFrom,
    capturedAt,
  };
}

export class ApplicationSubmissionService {
  constructor(private readonly dependencies: ApplicationSubmissionDependencies) {}

  async submit(input: SubmitApplicationInput): Promise<Application> {
    if (!canEnterPortal(input.principal, 'candidate')) {
      throw new OperationalError('forbidden', 'فقط کارجوی فعال می‌تواند درخواست شغلی ثبت کند.');
    }

    const { reader, applications, privateFiles, ids } = this.dependencies;
    const [user, profile, resume, job, questions, existing] = await Promise.all([
      reader.findUserById(input.principal.userId),
      reader.findCandidateProfileByUserId(input.principal.userId),
      reader.findResumeVersionById(input.resumeVersionId),
      reader.findJobById(input.jobId),
      reader.listJobQuestions(input.jobId),
      applications.findByJobAndCandidate(input.jobId, input.principal.userId),
    ]);

    if (!user || user.id !== input.principal.userId || user.status !== 'active' || !user.accountRoles.includes('candidate')) {
      throw new OperationalError('forbidden', 'حساب کارجو برای ثبت درخواست معتبر نیست.');
    }
    if (!profile || profile.userId !== user.id) throw new OperationalError('validation_error', 'پروفایل کارجو باید پیش از درخواست تکمیل شود.');
    if (!resume || resume.candidateProfileId !== profile.id) throw new OperationalError('forbidden', 'نسخه رزومه متعلق به این پروفایل نیست.');
    if (!resume.isCurrent) throw new OperationalError('conflict', 'فقط نسخه فعلی رزومه برای درخواست تازه قابل استفاده است.');
    if (!job) throw new OperationalError('not_found', 'فرصت شغلی پیدا نشد.');
    if (!['published_pending_review', 'active_verified'].includes(job.status)) {
      throw new OperationalError('conflict', 'این فرصت در حال حاضر درخواست تازه نمی‌پذیرد.');
    }
    if (job.expiresAt && Date.parse(job.expiresAt) <= Date.parse(input.now)) {
      throw new OperationalError('conflict', 'مهلت این فرصت به پایان رسیده است.');
    }
    if (existing) throw new OperationalError('conflict', 'برای این فرصت قبلاً درخواست ثبت شده است.');

    const resumeFile = await privateFiles.findById(resume.fileId);
    assertOwnedCleanFile(resumeFile, user.id, 'resume');

    const suppliedAnswers = new Map<string, CreateApplicationBody['answers'][number]>();
    for (const answer of input.answers) {
      if (suppliedAnswers.has(answer.questionId)) throw new OperationalError('validation_error', 'هر سؤال فقط یک پاسخ می‌پذیرد.');
      suppliedAnswers.set(answer.questionId, answer);
    }
    const questionById = new Map(questions.map((question) => [question.id, question]));
    for (const answer of input.answers) {
      if (!questionById.has(answer.questionId)) throw new OperationalError('validation_error', 'یکی از پاسخ‌ها به این آگهی تعلق ندارد.');
    }

    const applicationId = ids.create('application');
    const normalizedAnswers: ApplicationAnswer[] = [];
    for (const question of [...questions].sort((left, right) => left.position - right.position)) {
      const active = questionConditionMatches(question, suppliedAnswers);
      const supplied = suppliedAnswers.get(question.id);
      if (!active && supplied) throw new OperationalError('validation_error', `سؤال «${question.prompt}» در این مسیر فعال نیست.`);
      if (!active) continue;
      if (question.required && (!supplied || !isNonEmpty(supplied.value))) {
        throw new OperationalError('validation_error', `پاسخ سؤال «${question.prompt}» اجباری است.`);
      }
      if (!supplied) continue;
      if (question.type === 'file') {
        if (!supplied.fileId) throw new OperationalError('validation_error', `فایل سؤال «${question.prompt}» اجباری است.`);
        const answerFile = await privateFiles.findById(supplied.fileId);
        assertOwnedCleanFile(answerFile, user.id, 'application_answer');
        normalizedAnswers.push({ id: ids.create('application_answer'), applicationId, questionId: question.id, value: 'private_file', fileId: supplied.fileId });
        continue;
      }
      validateAnswerType(question, supplied.value);
      normalizedAnswers.push({
        id: ids.create('application_answer'),
        applicationId,
        questionId: question.id,
        value: Array.isArray(supplied.value) ? [...supplied.value] : supplied.value,
      });
    }

    const application: Application = {
      id: applicationId,
      jobId: job.id,
      candidateUserId: user.id,
      resumeVersionId: resume.id,
      profileSnapshot: snapshotProfile(profile, user.mobileE164, input.now),
      status: 'submitted',
      hiringConfirmation: 'not_applicable',
      submittedAt: input.now,
      updatedAt: input.now,
    };
    const initialStatusEvent: StatusEvent = {
      id: ids.create('status_event'),
      applicationId,
      toStatus: 'submitted',
      actorUserId: user.id,
      actorRole: 'candidate',
      createdAt: input.now,
    };

    await applications.createSubmission({ application, answers: normalizedAnswers, initialStatusEvent });
    return application;
  }
}
