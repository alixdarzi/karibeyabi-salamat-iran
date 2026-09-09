import assert from 'node:assert/strict';
import test from 'node:test';
import { OperationalError } from '../lib/application/errors.js';
import { inspectPrivateUpload, inspectResumePdf, ResumeUploadService } from '../lib/application/resume-upload-service.js';
import type { PrivateUploadTicket, ResumeUploadRepository } from '../lib/contracts/providers.js';
import type { CandidateProfile, PrivateFile, ResumeVersion } from '../lib/domain/model.js';

const now = '2026-08-28T09:00:00.000Z';
const candidate = {
  userId: 'user-1',
  accountStatus: 'active' as const,
  accountRoles: ['candidate' as const],
  staffRoles: [],
  organizationMemberships: [],
};
const otherCandidate = { ...candidate, userId: 'user-2' };
const employer = {
  userId: 'employer-1',
  accountStatus: 'active' as const,
  accountRoles: ['employer' as const],
  staffRoles: [],
  organizationMemberships: [],
};
const support = {
  userId: 'support-1',
  accountStatus: 'active' as const,
  accountRoles: [],
  staffRoles: ['support' as const],
  organizationMemberships: [],
};
const profile: CandidateProfile = {
  id: 'profile-1',
  userId: candidate.userId,
  occupationId: 'nursing',
  specialtyIds: [],
  serviceLineIds: [],
  preferredCityIds: ['tehran'],
  education: [],
  workExperience: [],
  skills: [],
  preferredEmploymentTypes: ['full_time'],
  preferredShifts: ['rotating'],
  completionPercent: 75,
  updatedAt: now,
};
const uploadInput = {
  purpose: 'resume' as const,
  filename: 'resume.pdf',
  contentType: 'application/pdf',
  sizeBytes: 128,
  sha256: 'a'.repeat(64),
};

function harness(input: { profile?: CandidateProfile | null; activeTickets?: number } = {}) {
  const files = new Map<string, PrivateFile>();
  const tickets = new Map<string, PrivateUploadTicket>();
  const versions: ResumeVersion[] = [];
  let sequence = 0;
  const repository: ResumeUploadRepository & {
    findCandidateProfileByUserId(userId: string): Promise<CandidateProfile | null>;
    findCurrentResumeVersion(candidateProfileId: string): Promise<ResumeVersion | null>;
    saveCandidateProfile(value: CandidateProfile): Promise<void>;
    create(file: PrivateFile): Promise<void>;
    findById(id: string): Promise<PrivateFile | null>;
    updateScanStatus(id: string, status: PrivateFile['scanStatus'], scannerReference?: string): Promise<void>;
  } = {
    async findCandidateProfileByUserId(userId) {
      const selected = input.profile === undefined ? profile : input.profile;
      return selected?.userId === userId ? selected : null;
    },
    async findCurrentResumeVersion(candidateProfileId) {
      return versions.find((version) => version.candidateProfileId === candidateProfileId && version.isCurrent) ?? null;
    },
    async saveCandidateProfile() {},
    async create(file) { files.set(file.id, structuredClone(file)); },
    async findById(id) { return files.get(id) ?? null; },
    async updateScanStatus(id, status, scannerReference) {
      const file = files.get(id);
      void scannerReference;
      if (file) files.set(id, { ...file, scanStatus: status });
    },
    async countActiveUploadTickets(ownerUserId, at) {
      if (input.activeTickets !== undefined) return input.activeTickets;
      return [...tickets.values()].filter((ticket) => ticket.ownerUserId === ownerUserId && !ticket.consumedAt && ticket.expiresAt > at).length;
    },
    async createUploadTicket(value) {
      files.set(value.file.id, structuredClone(value.file));
      tickets.set(value.ticket.tokenHash, structuredClone(value.ticket));
    },
    async findUploadTicketByTokenHash(tokenHash) { return tickets.get(tokenHash) ?? null; },
    async claimUploadTicket(ticketId, claimedAt) {
      const entry = [...tickets.entries()].find(([, ticket]) => ticket.id === ticketId);
      if (!entry || entry[1].consumedAt || entry[1].expiresAt <= claimedAt) return false;
      tickets.set(entry[0], { ...entry[1], consumedAt: claimedAt });
      return true;
    },
    async createCurrentResumeVersion(version) {
      versions.forEach((current, index) => {
        if (current.candidateProfileId === version.candidateProfileId && current.isCurrent) versions[index] = { ...current, isCurrent: false };
      });
      versions.push(structuredClone(version));
    },
  };
  const service = new ResumeUploadService({
    repository,
    ids: { create(scope) { sequence += 1; return `${scope}-${sequence}`; } },
    tokens: {
      create() { return 'raw-secret-token'; },
      async hash(value) { return `digest-${value.length}`; },
    },
  });
  return { service, files, tickets, versions };
}

test('resume ticket stores only a hash and creates pending private metadata', async () => {
  const setup = harness();
  const result = await setup.service.createTicket(candidate, uploadInput, now);
  assert.match(result.uploadUrl, /ticket=raw-secret-token/);
  assert.equal(setup.tickets.has(`digest-${'resume-upload:raw-secret-token'.length}`), true);
  assert.equal([...setup.tickets.values()][0]?.tokenHash.includes('raw-secret-token'), false);
  assert.equal([...setup.tickets.values()][0]?.tokenHash, `digest-${'resume-upload:raw-secret-token'.length}`);
  assert.equal([...setup.files.values()][0]?.scanStatus, 'pending');
  assert.equal([...setup.files.values()][0]?.objectKey, `resume/${candidate.userId}/${result.fileId}`);
  assert.equal(JSON.stringify([...setup.tickets.values()]).includes('raw-secret-token'), false);
});

test('ticket creation rejects invalid PDF metadata and excessive active uploads', async () => {
  const wrongType = harness();
  await assert.rejects(
    () => wrongType.service.createTicket(candidate, { ...uploadInput, contentType: 'text/plain' }, now),
    (error: unknown) => error instanceof OperationalError && error.code === 'file_rejected',
  );
  await assert.rejects(
    () => wrongType.service.createTicket(candidate, { ...uploadInput, sizeBytes: 6 * 1024 * 1024 }, now),
    (error: unknown) => error instanceof OperationalError && error.code === 'file_rejected',
  );
  const saturated = harness({ activeTickets: 3 });
  await assert.rejects(
    () => saturated.service.createTicket(candidate, uploadInput, now),
    (error: unknown) => error instanceof OperationalError && error.code === 'rate_limited',
  );
});

test('application answer upload tickets support private PDF and image evidence', async () => {
  const setup = harness();
  const ticket = await setup.service.createTicket(candidate, {
    purpose: 'application_answer', filename: 'evidence.png', contentType: 'image/png', sizeBytes: 20, sha256: 'd'.repeat(64),
  }, now);
  const file = setup.files.get(ticket.fileId);
  assert.equal(file?.purpose, 'application_answer');
  assert.equal(file?.contentType, 'image/png');
  assert.equal(file?.objectKey, `application_answer/${candidate.userId}/${ticket.fileId}`);
  assert.equal((await setup.service.claimTicket(candidate, ticket.fileId, 'raw-secret-token', now)).id, ticket.fileId);
});

test('professional credential upload tickets preserve PDF or image content type', async () => {
  const setup = harness();
  const ticket = await setup.service.createTicket(candidate, {
    purpose: 'professional_credential', filename: 'license.jpeg', contentType: 'image/jpeg', sizeBytes: 128, sha256: 'e'.repeat(64),
  }, now);
  const file = setup.files.get(ticket.fileId);
  assert.equal(file?.purpose, 'professional_credential');
  assert.equal(file?.contentType, 'image/jpeg');
  assert.equal((await setup.service.claimTicket(candidate, ticket.fileId, 'raw-secret-token', now)).id, ticket.fileId);
});

test('market upload tickets accept active candidates and employers but reject staff-only accounts', async () => {
  const imageSetup = harness();
  const imageTicket = await imageSetup.service.createTicket(candidate, {
    purpose: 'market_listing_image', filename: 'device.webp', contentType: 'image/webp', sizeBytes: 256, sha256: 'f'.repeat(64),
  }, now);
  assert.equal(imageSetup.files.get(imageTicket.fileId)?.objectKey, `market_listing_image/${candidate.userId}/${imageTicket.fileId}`);

  const documentSetup = harness();
  const documentTicket = await documentSetup.service.createTicket(employer, {
    purpose: 'market_listing_document', filename: 'ownership.pdf', contentType: 'application/pdf', sizeBytes: 256, sha256: 'b'.repeat(64),
  }, now);
  assert.equal(documentSetup.files.get(documentTicket.fileId)?.ownerUserId, employer.userId);

  const staffSetup = harness();
  await assert.rejects(
    () => staffSetup.service.createTicket(support, {
      purpose: 'market_listing_image', filename: 'device.png', contentType: 'image/png', sizeBytes: 256, sha256: 'c'.repeat(64),
    }, now),
    (error: unknown) => error instanceof OperationalError && error.code === 'forbidden',
  );
});

test('upload ticket is owner-bound and can be claimed only once', async () => {
  const setup = harness();
  const result = await setup.service.createTicket(candidate, uploadInput, now);
  await assert.rejects(
    () => setup.service.claimTicket(otherCandidate, result.fileId, 'raw-secret-token', now),
    (error: unknown) => error instanceof OperationalError && error.code === 'unauthorized',
  );
  const file = await setup.service.claimTicket(candidate, result.fileId, 'raw-secret-token', now);
  assert.equal(file.id, result.fileId);
  await assert.rejects(
    () => setup.service.claimTicket(candidate, result.fileId, 'raw-secret-token', now),
    (error: unknown) => error instanceof OperationalError && error.code === 'unauthorized',
  );
});

test('PDF structural inspection accepts passive documents and blocks active content', () => {
  const encode = (value: string) => new TextEncoder().encode(value);
  assert.deepEqual(inspectResumePdf(encode('%PDF-1.7\n1 0 obj\n<<>>\nendobj\n%%EOF')), { safe: true, scannerReference: 'pdf-structural-v1' });
  assert.equal(inspectResumePdf(encode('%PDF-1.7\n/OpenAction 1 0 R\n%%EOF')).safe, false);
  assert.equal(inspectResumePdf(encode('%PDF-1.7\n/EmbeddedFile\n%%EOF')).safe, false);
  assert.equal(inspectResumePdf(encode('%PDF-1.7\nno trailer')).safe, false);
  assert.equal(inspectResumePdf(encode('not a pdf at all')).safe, false);
});

test('private image inspection verifies JPEG and PNG signatures and trailers', () => {
  const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0xff, 0xd9]);
  const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0, 0x49, 0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82]);
  assert.equal(inspectPrivateUpload(jpeg, 'image/jpeg').safe, true);
  assert.equal(inspectPrivateUpload(png, 'image/png').safe, true);
  assert.equal(inspectPrivateUpload(jpeg.subarray(0, jpeg.length - 1), 'image/jpeg').safe, false);
  assert.equal(inspectPrivateUpload(png.subarray(1), 'image/png').safe, false);
});

test('private image inspection validates the RIFF and WEBP markers', () => {
  const webp = new Uint8Array([0x52, 0x49, 0x46, 0x46, 8, 0, 0, 0, 0x57, 0x45, 0x42, 0x50, 0x56, 0x50, 0x38, 0x20]);
  assert.equal(inspectPrivateUpload(webp, 'image/webp').safe, true);
  assert.equal(inspectPrivateUpload(webp.subarray(1), 'image/webp').safe, false);
});

test('current resume version requires an owned clean file and is idempotent', async () => {
  const setup = harness();
  const pending: PrivateFile = {
    id: 'file-1', ownerUserId: candidate.userId, purpose: 'resume', objectKey: 'resume/user-1/file-1',
    originalFilename: 'resume.pdf', contentType: 'application/pdf', sizeBytes: 128, sha256: 'a'.repeat(64), scanStatus: 'pending', createdAt: now,
  };
  setup.files.set(pending.id, pending);
  await assert.rejects(
    () => setup.service.createResumeVersion(candidate, { fileId: pending.id }, now),
    (error: unknown) => error instanceof OperationalError && error.code === 'file_rejected',
  );
  setup.files.set(pending.id, { ...pending, scanStatus: 'clean' });
  const first = await setup.service.createResumeVersion(candidate, { fileId: pending.id }, now);
  const again = await setup.service.createResumeVersion(candidate, { fileId: pending.id }, now);
  assert.equal(again.id, first.id);
  assert.equal(setup.versions.length, 1);

  const foreign = { ...pending, id: 'file-2', ownerUserId: otherCandidate.userId, scanStatus: 'clean' as const };
  setup.files.set(foreign.id, foreign);
  await assert.rejects(
    () => setup.service.createResumeVersion(candidate, { fileId: foreign.id }, now),
    (error: unknown) => error instanceof OperationalError && error.code === 'forbidden',
  );
});

test('resume version cannot be created before the candidate profile exists', async () => {
  const setup = harness({ profile: null });
  setup.files.set('file-1', {
    id: 'file-1', ownerUserId: candidate.userId, purpose: 'resume', objectKey: 'resume/user-1/file-1',
    originalFilename: 'resume.pdf', contentType: 'application/pdf', sizeBytes: 128, sha256: 'a'.repeat(64), scanStatus: 'clean', createdAt: now,
  });
  await assert.rejects(
    () => setup.service.createResumeVersion(candidate, { fileId: 'file-1' }, now),
    (error: unknown) => error instanceof OperationalError && error.code === 'validation_error',
  );
});
