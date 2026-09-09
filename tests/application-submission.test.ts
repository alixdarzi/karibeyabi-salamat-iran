import assert from 'node:assert/strict';
import test from 'node:test';
import { ApplicationSubmissionService } from '../lib/application/application-submission-service.js';
import { OperationalError } from '../lib/application/errors.js';
import type {
  ApplicationRepository,
  ApplicationSubmissionReader,
  EntityIdProvider,
  PrivateFileRepository,
} from '../lib/contracts/providers.js';
import type {
  Application,
  CandidateProfile,
  Job,
  JobQuestion,
  PrivateFile,
  ResumeVersion,
  User,
} from '../lib/domain/model.js';

const now = '2026-08-27T12:00:00.000Z';
const user: User = { id: 'user-1', mobileE164: '+989121234567', status: 'active', accountRoles: ['candidate'], createdAt: now, updatedAt: now };
const profile: CandidateProfile = {
  id: 'profile-1', userId: user.id, displayName: 'کارجوی نمونه', occupationId: 'nursing', specialtyIds: ['icu'], serviceLineIds: ['critical-care'], preferredCityIds: ['tehran'],
  education: [{ id: 'edu-1', degree: 'کارشناسی', field: 'پرستاری' }],
  workExperience: [{ id: 'work-1', title: 'پرستار ICU', organizationName: 'مرکز نمونه', startedOn: '2022-01-01', current: true }],
  skills: ['مراقبت ویژه'], preferredEmploymentTypes: ['full_time'], preferredShifts: ['rotating'], completionPercent: 80, updatedAt: now,
};
const resume: ResumeVersion = { id: 'resume-1', candidateProfileId: profile.id, fileId: 'resume-file', originalFilename: 'resume.pdf', createdAt: now, isCurrent: true };
const job: Job = {
  id: 'job-1', organizationId: 'org-1', locationId: 'location-1', createdByMemberId: 'member-1', title: 'پرستار ICU', primaryOccupationId: 'nursing', acceptedOccupationIds: ['nursing'], specialtyIds: ['icu'], serviceLineIds: ['critical-care'], professionalCapacityIds: [], employmentType: 'full_time', schedule: [], shifts: ['rotating'], compensation: { basis: 'negotiable' }, openings: 2, requiredLicenseIds: [], responsibilities: 'مراقبت از بیمار', status: 'active_verified', publishedAt: now, expiresAt: '2026-09-27T12:00:00.000Z', createdAt: now, updatedAt: now,
};
const questions: JobQuestion[] = [
  { id: 'q-years', jobId: job.id, prompt: 'سابقه ICU', type: 'number', required: true, position: 1 },
  { id: 'q-license', jobId: job.id, prompt: 'مدرک تکمیلی', type: 'file', required: true, position: 2 },
];
const files = new Map<string, PrivateFile>([
  ['resume-file', { id: 'resume-file', ownerUserId: user.id, purpose: 'resume', objectKey: 'private/resume', originalFilename: 'resume.pdf', contentType: 'application/pdf', sizeBytes: 1000, sha256: 'a'.repeat(64), scanStatus: 'clean', createdAt: now }],
  ['answer-file', { id: 'answer-file', ownerUserId: user.id, purpose: 'application_answer', objectKey: 'private/answer', originalFilename: 'evidence.pdf', contentType: 'application/pdf', sizeBytes: 1000, sha256: 'b'.repeat(64), scanStatus: 'clean', createdAt: now }],
]);

function harness(overrides: { principalRole?: 'candidate' | 'employer'; job?: Job | null; resume?: ResumeVersion | null; existing?: Application | null; files?: Map<string, PrivateFile> } = {}) {
  const submissions: Parameters<ApplicationRepository['createSubmission']>[0][] = [];
  const reader: ApplicationSubmissionReader = {
    async findUserById() { return user; },
    async findCandidateProfileByUserId() { return profile; },
    async findResumeVersionById() { return overrides.resume === undefined ? resume : overrides.resume; },
    async findJobById() { return overrides.job === undefined ? job : overrides.job; },
    async listJobQuestions() { return questions; },
  };
  const applications: ApplicationRepository = {
    async findByJobAndCandidate() { return overrides.existing ?? null; },
    async createSubmission(input) { submissions.push(structuredClone(input)); },
  };
  let sequence = 0;
  const ids: EntityIdProvider = { create(scope) { sequence += 1; return `${scope}-${sequence}`; } };
  const fileRepository: PrivateFileRepository = {
    async create() {},
    async findById(id) { return (overrides.files ?? files).get(id) ?? null; },
    async updateScanStatus() {},
  };
  return {
    service: new ApplicationSubmissionService({ reader, applications, privateFiles: fileRepository, ids }),
    submissions,
    input: {
      principal: { userId: user.id, accountStatus: 'active' as const, accountRoles: [overrides.principalRole ?? 'candidate'], staffRoles: [], organizationMemberships: [] },
      jobId: job.id,
      resumeVersionId: resume.id,
      answers: [
        { questionId: 'q-years', value: 4 },
        { questionId: 'q-license', value: 'ignored-file-label', fileId: 'answer-file' },
      ],
      now,
    },
  };
}

test('submission atomically carries application, normalized answers and initial status event', async () => {
  const setup = harness();
  const application = await setup.service.submit(setup.input);
  assert.equal(setup.submissions.length, 1);
  assert.equal(application.status, 'submitted');
  assert.equal(application.hiringConfirmation, 'not_applicable');
  assert.equal(setup.submissions[0].answers[1]?.value, 'private_file');
  assert.equal(setup.submissions[0].initialStatusEvent.toStatus, 'submitted');
  assert.equal(setup.submissions[0].initialStatusEvent.actorRole, 'candidate');
});

test('application snapshot remains unchanged after the live profile is edited', async () => {
  const setup = harness();
  await setup.service.submit(setup.input);
  const captured = setup.submissions[0].application.profileSnapshot;
  profile.specialtyIds.push('emergency');
  profile.education[0].field = 'ویرایش‌شده';
  profile.skills.push('مهارت تازه');
  assert.deepEqual(captured.specialtyIds, ['icu']);
  assert.deepEqual(captured.serviceLineIds, ['critical-care']);
  assert.deepEqual(captured.preferredCityIds, ['tehran']);
  assert.deepEqual(captured.preferredEmploymentTypes, ['full_time']);
  assert.deepEqual(captured.preferredShifts, ['rotating']);
  assert.equal(captured.education[0]?.field, 'پرستاری');
  assert.deepEqual(captured.skills, ['مراقبت ویژه']);
  profile.specialtyIds.pop();
  profile.education[0].field = 'پرستاری';
  profile.skills.pop();
});

test('employer role and duplicate application are rejected before any write', async () => {
  const employer = harness({ principalRole: 'employer' });
  await assert.rejects(() => employer.service.submit(employer.input), (error: unknown) => error instanceof OperationalError && error.code === 'forbidden');
  assert.equal(employer.submissions.length, 0);

  const existing = { ...harness().submissions[0], id: 'existing' } as unknown as Application;
  const duplicate = harness({ existing });
  await assert.rejects(() => duplicate.service.submit(duplicate.input), (error: unknown) => error instanceof OperationalError && error.code === 'conflict');
  assert.equal(duplicate.submissions.length, 0);
});

test('closed or expired jobs reject submissions', async () => {
  const closed = harness({ job: { ...job, status: 'closed' } });
  await assert.rejects(() => closed.service.submit(closed.input), /درخواست تازه نمی‌پذیرد/);
  const expired = harness({ job: { ...job, expiresAt: '2026-08-27T11:59:00.000Z' } });
  await assert.rejects(() => expired.service.submit(expired.input), /مهلت این فرصت/);
});

test('resume ownership and clean scan are mandatory', async () => {
  const foreign = harness({ resume: { ...resume, candidateProfileId: 'profile-other' } });
  await assert.rejects(() => foreign.service.submit(foreign.input), (error: unknown) => error instanceof OperationalError && error.code === 'forbidden');

  const outdated = harness({ resume: { ...resume, isCurrent: false } });
  await assert.rejects(() => outdated.service.submit(outdated.input), (error: unknown) => error instanceof OperationalError && error.code === 'conflict');

  const unsafeFiles = new Map(files);
  unsafeFiles.set('resume-file', { ...files.get('resume-file')!, scanStatus: 'pending' });
  const unsafe = harness({ files: unsafeFiles });
  await assert.rejects(() => unsafe.service.submit(unsafe.input), (error: unknown) => error instanceof OperationalError && error.code === 'file_rejected');
  assert.equal(unsafe.submissions.length, 0);
});

test('required, unknown and duplicate answers fail without a partial submission', async () => {
  const missing = harness();
  await assert.rejects(() => missing.service.submit({ ...missing.input, answers: [] }), /اجباری است/);
  assert.equal(missing.submissions.length, 0);

  const unknown = harness();
  await assert.rejects(() => unknown.service.submit({ ...unknown.input, answers: [...unknown.input.answers, { questionId: 'q-other', value: 'x' }] }), /به این آگهی تعلق ندارد/);
  assert.equal(unknown.submissions.length, 0);

  const duplicate = harness();
  await assert.rejects(() => duplicate.service.submit({ ...duplicate.input, answers: [...duplicate.input.answers, { questionId: 'q-years', value: 5 }] }), /فقط یک پاسخ/);
  assert.equal(duplicate.submissions.length, 0);
});
