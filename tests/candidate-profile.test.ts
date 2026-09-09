import assert from 'node:assert/strict';
import test from 'node:test';
import { CandidateProfileService } from '../lib/application/candidate-profile-service.js';
import { OperationalError } from '../lib/application/errors.js';
import type { CandidateProfileRepository, PrivateFileRepository } from '../lib/contracts/providers.js';
import type { CandidateProfile, PrivateFile, ResumeVersion } from '../lib/domain/model.js';

const now = '2026-08-28T12:00:00.000Z';
const principal = { userId: 'user-1', accountStatus: 'active' as const, accountRoles: ['candidate' as const], staffRoles: [], organizationMemberships: [] };
const profile: CandidateProfile = {
  id: 'profile-1',
  userId: 'user-1',
  displayName: 'کارجوی نمونه',
  occupationId: 'nursing',
  specialtyIds: ['icu'],
  serviceLineIds: ['critical-care'],
  preferredCityIds: ['tehran'],
  education: [{ id: 'edu-1', degree: 'کارشناسی', field: 'پرستاری' }],
  workExperience: [],
  skills: ['مراقبت ویژه'],
  preferredEmploymentTypes: ['full_time'],
  preferredShifts: ['rotating'],
  expectedCompensation: { basis: 'negotiable', displayText: 'توافقی' },
  completionPercent: 90,
  updatedAt: now,
};
const resume: ResumeVersion = { id: 'resume-1', candidateProfileId: profile.id, fileId: 'file-1', originalFilename: 'resume.pdf', createdAt: now, isCurrent: true };
const cleanFile: PrivateFile = { id: 'file-1', ownerUserId: 'user-1', purpose: 'resume', objectKey: 'private/resume.pdf', originalFilename: 'resume.pdf', contentType: 'application/pdf', sizeBytes: 1024, sha256: 'a'.repeat(64), scanStatus: 'clean', createdAt: now };

function harness(input: { profile?: CandidateProfile | null; resume?: ResumeVersion | null; file?: PrivateFile | null } = {}) {
  let storedProfile = input.profile === undefined ? structuredClone(profile) : input.profile ? structuredClone(input.profile) : null;
  const storedResume = input.resume === undefined ? structuredClone(resume) : input.resume ? structuredClone(input.resume) : null;
  const storedFile = input.file === undefined ? structuredClone(cleanFile) : input.file ? structuredClone(input.file) : null;
  const profiles: CandidateProfileRepository = {
    async findCandidateProfileByUserId() { return storedProfile ? structuredClone(storedProfile) : null; },
    async findCurrentResumeVersion(candidateProfileId) { return storedResume?.candidateProfileId === candidateProfileId ? structuredClone(storedResume) : null; },
    async saveCandidateProfile(next) { storedProfile = structuredClone(next); },
  };
  const privateFiles: PrivateFileRepository = {
    async create() {},
    async findById(id) { return storedFile?.id === id ? structuredClone(storedFile) : null; },
    async updateScanStatus() {},
  };
  return {
    service: new CandidateProfileService({ profiles, privateFiles, ids: { create: () => 'profile-new' } }),
    stored: () => storedProfile,
  };
}

test('candidate profile bundle exposes only an owned current resume and its scan readiness', async () => {
  const ready = await harness().service.read(principal);
  assert.equal(ready.currentResume?.version.id, 'resume-1');
  assert.equal(ready.currentResume?.scanStatus, 'clean');
  assert.equal(ready.applicationReady, true);

  const pending = await harness({ file: { ...cleanFile, scanStatus: 'pending' } }).service.read(principal);
  assert.equal(pending.currentResume?.scanStatus, 'pending');
  assert.equal(pending.applicationReady, false);

  const foreign = await harness({ file: { ...cleanFile, ownerUserId: 'user-other' } }).service.read(principal);
  assert.equal(foreign.currentResume, null);
  assert.equal(foreign.applicationReady, false);
});

test('profile read returns a useful empty state before profile creation', async () => {
  assert.deepEqual(await harness({ profile: null }).service.read(principal), {
    profile: null,
    currentResume: null,
    applicationReady: false,
  });
});

test('profile update persists desired city and work preferences while preserving structured history', async () => {
  const setup = harness();
  const result = await setup.service.update(principal, {
    displayName: '  نام تازه  ',
    occupationId: 'nursing',
    preferredCityIds: ['tehran', 'tehran', 'karaj'],
    preferredEmploymentTypes: ['part_time'],
    preferredShifts: ['night'],
    expectedCompensation: { basis: 'negotiable', displayText: '  ۳۰ تا ۳۵ میلیون تومان  ' },
    availableFrom: '2026-09-10',
  }, '2026-08-28T13:00:00.000Z');
  assert.deepEqual(result.profile?.preferredCityIds, ['tehran', 'karaj']);
  assert.deepEqual(result.profile?.education, profile.education);
  assert.deepEqual(result.profile?.skills, profile.skills);
  assert.equal(result.profile?.displayName, 'نام تازه');
  assert.equal(result.profile?.expectedCompensation?.displayText, '۳۰ تا ۳۵ میلیون تومان');
  assert.equal(setup.stored()?.updatedAt, '2026-08-28T13:00:00.000Z');
});

test('invalid preferences and non-candidate access are rejected before persistence', async () => {
  const setup = harness();
  await assert.rejects(
    () => setup.service.update(principal, { occupationId: 'nursing', preferredShifts: ['invalid' as 'night'] }, now),
    (error: unknown) => error instanceof OperationalError && error.code === 'validation_error',
  );
  await assert.rejects(
    () => setup.service.read({ ...principal, accountRoles: ['employer'] }),
    (error: unknown) => error instanceof OperationalError && error.code === 'forbidden',
  );
});
