import assert from 'node:assert/strict';
import test from 'node:test';
import { requestLoginOtp, verifyLoginOtp } from '../lib/application/auth-service.js';
import { OperationalError } from '../lib/application/errors.js';
import {
  createPrivateDownloadTicket,
  createPrivateUploadTicket,
} from '../lib/application/private-file-service.js';
import type {
  AuthRepository,
  OtpChallenge,
  Session,
} from '../lib/contracts/providers.js';
import {
  canEnterPortal,
  canManageOrganization,
  hasStaffCapability,
  type AuthenticatedPrincipal,
} from '../lib/domain/access-control.js';
import { clearSessionCookie, createSessionCookie, evaluateOtpAttempt } from '../lib/domain/auth.js';
import type { PrivateFile, User } from '../lib/domain/model.js';

const now = '2026-08-26T12:00:00.000Z';

function principal(overrides: Partial<AuthenticatedPrincipal> = {}): AuthenticatedPrincipal {
  return {
    userId: 'user-1',
    accountStatus: 'active',
    accountRoles: ['candidate'],
    staffRoles: [],
    organizationMemberships: [],
    ...overrides,
  };
}

test('staff portal requires a server-side staff assignment', () => {
  assert.equal(canEnterPortal(principal(), 'staff'), false);
  assert.equal(canEnterPortal(principal({ staffRoles: ['moderator'] }), 'staff'), true);
  assert.equal(hasStaffCapability(principal({ staffRoles: ['support'] }), 'review_credentials'), false);
  assert.equal(hasStaffCapability(principal({ staffRoles: ['support'] }), 'resolve_abuse_reports'), true);
  assert.equal(hasStaffCapability(principal({ staffRoles: ['admin'] }), 'grant_entitlements'), true);
});

test('organization actions require an active matching membership', () => {
  const recruiter = principal({
    accountRoles: ['employer'],
    organizationMemberships: [{ organizationId: 'org-1', role: 'recruiter', status: 'active' }],
  });
  assert.equal(canManageOrganization({ principal: recruiter, organizationId: 'org-1', action: 'manage_jobs' }), true);
  assert.equal(canManageOrganization({ principal: recruiter, organizationId: 'org-1', action: 'invite_members' }), false);
  assert.equal(canManageOrganization({ principal: recruiter, organizationId: 'org-2', action: 'review_applicants' }), false);
  assert.equal(canManageOrganization({
    principal: principal({
      accountRoles: ['employer'],
      organizationMemberships: [{ organizationId: 'org-1', role: 'owner', status: 'active' }],
    }),
    organizationId: 'org-1',
    action: 'invite_members',
  }), true);
});

test('OTP policy rejects expired, consumed and exhausted challenges', () => {
  assert.deepEqual(evaluateOtpAttempt({ expiresAt: '2026-08-26T12:02:00.000Z', failedAttempts: 0 }, now), { allowed: true });
  assert.deepEqual(evaluateOtpAttempt({ expiresAt: '2026-08-26T11:59:00.000Z', failedAttempts: 0 }, now), { allowed: false, reason: 'expired' });
  assert.deepEqual(evaluateOtpAttempt({ expiresAt: '2026-08-26T12:02:00.000Z', failedAttempts: 0, consumedAt: now }, now), { allowed: false, reason: 'consumed' });
  assert.deepEqual(evaluateOtpAttempt({ expiresAt: '2026-08-26T12:02:00.000Z', failedAttempts: 5 }, now), { allowed: false, reason: 'too_many_attempts' });
});

test('session cookie is host-only, secure and HttpOnly', () => {
  const cookie = createSessionCookie('opaque token', 3600);
  assert.match(cookie, /^__Host-health_session=/);
  assert.match(cookie, /Path=\//);
  assert.match(cookie, /HttpOnly/);
  assert.match(cookie, /Secure/);
  assert.match(cookie, /SameSite=Lax/);
  assert.doesNotMatch(cookie, /Domain=/);
  assert.match(clearSessionCookie(), /Max-Age=0/);
});

function createAuthHarness() {
  let challenge: OtpChallenge | null = null;
  let session: Session | null = null;
  const user: User = {
    id: 'user-1',
    mobileE164: '+989121234567',
    status: 'active',
    accountRoles: [],
    createdAt: now,
    updatedAt: now,
  };
  const repository: AuthRepository = {
    findUserByMobile: async (mobile) => mobile === user.mobileE164 ? user : null,
    createUser: async () => user,
    createOtpChallenge: async (value) => { challenge = value; },
    getOtpChallenge: async (id) => challenge?.id === id ? challenge : null,
    updateOtpChallenge: async (value) => { challenge = value; },
    consumeOtpChallenge: async (id, consumedAt) => {
      if (!challenge || challenge.id !== id || challenge.consumedAt) return false;
      challenge = { ...challenge, consumedAt };
      return true;
    },
    incrementOtpFailedAttempts: async (id) => {
      if (!challenge || challenge.id !== id) return 0;
      challenge = { ...challenge, failedAttempts: challenge.failedAttempts + 1 };
      return challenge.failedAttempts;
    },
    createSession: async (value) => { session = value; },
    getSessionByTokenHash: async (hash) => session?.tokenHash === hash ? session : null,
    revokeSession: async (_id, revokedAt) => { if (session) session = { ...session, revokedAt }; },
  };
  const sent: Array<{ to: string; code: string }> = [];
  let id = 0;
  return {
    repository,
    sent,
    getChallenge: () => challenge,
    getSession: () => session,
    dependencies: {
      repository,
      sms: {
        sendTemplate: async (input: { toMobileE164: string; variables: Record<string, string> }) => {
          sent.push({ to: input.toMobileE164, code: input.variables.code });
          return { providerMessageId: 'sms-1', acceptedAt: now };
        },
      },
      rateLimiter: { consume: async () => ({ allowed: true, remaining: 4 }) },
      secrets: {
        randomNumericCode: async () => '54321',
        randomOpaqueToken: async () => 'opaque-session-token',
        hashSecret: async (value: string) => `hash:${value}`,
        verifySecret: async (value: string, expectedHash: string) => `hash:${value}` === expectedHash,
      },
      newId: () => `id-${++id}`,
    },
  };
}

test('OTP service normalizes mobile, sends code and creates one-time session', async () => {
  const harness = createAuthHarness();
  const requested = await requestLoginOtp({
    mobile: '۰۹۱۲ ۱۲۳ ۴۵۶۷',
    context: { requestId: 'req-1', ipHash: 'ip-hash', now },
  }, harness.dependencies);
  assert.equal(harness.sent[0]?.to, '+989121234567');
  assert.equal(harness.sent[0]?.code, '54321');
  const verified = await verifyLoginOtp({ challengeId: requested.challengeId, code: '54321', now }, harness.dependencies);
  assert.equal(verified.user.id, 'user-1');
  assert.equal(verified.sessionToken, 'opaque-session-token');
  assert.equal(harness.getChallenge()?.consumedAt, now);
  assert.equal(harness.getSession()?.tokenHash, 'hash:session:opaque-session-token');
  await assert.rejects(
    () => verifyLoginOtp({ challengeId: requested.challengeId, code: '54321', now }, harness.dependencies),
    (error: unknown) => error instanceof OperationalError && error.code === 'unauthorized',
  );
});

test('wrong OTP increments failed attempts without creating a session', async () => {
  const harness = createAuthHarness();
  const requested = await requestLoginOtp({
    mobile: '09121234567',
    context: { requestId: 'req-1', ipHash: 'ip-hash', now },
  }, harness.dependencies);
  await assert.rejects(
    () => verifyLoginOtp({ challengeId: requested.challengeId, code: '00000', now }, harness.dependencies),
    (error: unknown) => error instanceof OperationalError && error.code === 'unauthorized',
  );
  assert.equal(harness.getChallenge()?.failedAttempts, 1);
  assert.equal(harness.getSession(), null);
});

function createFileHarness() {
  const files = new Map<string, PrivateFile>();
  const accessEvents: string[] = [];
  return {
    files,
    accessEvents,
    dependencies: {
      repository: {
        create: async (file: PrivateFile) => { files.set(file.id, file); },
        findById: async (id: string) => files.get(id) ?? null,
        updateScanStatus: async (id: string, status: PrivateFile['scanStatus']) => {
          const file = files.get(id);
          if (file) files.set(id, { ...file, scanStatus: status });
        },
      },
      store: {
        createUploadTicket: async (input: { fileId: string }) => ({ uploadUrl: 'https://upload.invalid/ticket', objectKey: `private/${input.fileId}`, expiresAt: '2026-08-26T12:10:00.000Z' }),
        createDownloadTicket: async () => ({ downloadUrl: 'https://download.invalid/ticket', expiresAt: '2026-08-26T12:05:00.000Z' }),
        deleteObject: async () => undefined,
      },
      accessPolicy: { canDownload: async ({ file, viewerUserId }: { file: PrivateFile; viewerUserId: string }) => file.ownerUserId === viewerUserId },
      accessWriter: { append: async (event: { action: string }) => { accessEvents.push(event.action); } },
      audit: { append: async () => undefined },
      newId: () => 'file-1',
    },
  };
}

test('private files require approved type, size, hash and clean scan', async () => {
  const harness = createFileHarness();
  await assert.rejects(
    () => createPrivateUploadTicket({
      ownerUserId: 'user-1',
      now,
      file: { purpose: 'resume', filename: 'resume.exe', contentType: 'application/octet-stream', sizeBytes: 20, sha256: 'a'.repeat(64) },
    }, harness.dependencies),
    (error: unknown) => error instanceof OperationalError && error.code === 'file_rejected',
  );
  const ticket = await createPrivateUploadTicket({
    ownerUserId: 'user-1',
    now,
    file: { purpose: 'resume', filename: 'resume.pdf', contentType: 'application/pdf', sizeBytes: 1024, sha256: 'a'.repeat(64) },
  }, harness.dependencies);
  assert.equal(ticket.fileId, 'file-1');
  assert.equal(harness.files.get('file-1')?.scanStatus, 'pending');
  await assert.rejects(
    () => createPrivateDownloadTicket({ fileId: 'file-1', viewerUserId: 'user-1', now }, harness.dependencies),
    (error: unknown) => error instanceof OperationalError && error.code === 'file_rejected',
  );
  const file = harness.files.get('file-1');
  if (!file) throw new Error('Expected file metadata');
  harness.files.set('file-1', { ...file, scanStatus: 'clean' });
  const download = await createPrivateDownloadTicket({ fileId: 'file-1', viewerUserId: 'user-1', now }, harness.dependencies);
  assert.equal(download.downloadUrl, 'https://download.invalid/ticket');
  await assert.rejects(
    () => createPrivateDownloadTicket({ fileId: 'file-1', viewerUserId: 'user-2', now }, harness.dependencies),
    (error: unknown) => error instanceof OperationalError && error.code === 'forbidden',
  );
  assert.deepEqual(harness.accessEvents, ['upload_ticket_created', 'download_ticket_created']);
});
