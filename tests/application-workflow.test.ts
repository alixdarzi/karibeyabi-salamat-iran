import assert from 'node:assert/strict';
import test from 'node:test';
import { ApplicationWorkflowService } from '../lib/application/application-workflow-service.js';
import { OperationalError } from '../lib/application/errors.js';
import type {
  ApplicationWorkflowItem,
  ApplicationWorkflowRepository,
  EntityIdProvider,
} from '../lib/contracts/providers.js';
import type { AuthenticatedPrincipal } from '../lib/domain/access-control.js';
import type { Application } from '../lib/domain/model.js';
import { countsAsConfirmedHire } from '../lib/domain/policy.js';

const submittedAt = '2026-08-28T08:00:00.000Z';

function principal(input: {
  userId: string;
  role: 'candidate' | 'employer';
  organizationId?: string;
  membershipStatus?: 'invited' | 'active' | 'revoked';
}): AuthenticatedPrincipal {
  return {
    userId: input.userId,
    accountStatus: 'active',
    accountRoles: [input.role],
    staffRoles: [],
    organizationMemberships: input.organizationId ? [{
      organizationId: input.organizationId,
      role: 'recruiter',
      status: input.membershipStatus ?? 'active',
    }] : [],
  };
}

function application(status: Application['status'] = 'submitted'): Application {
  return {
    id: 'application-1',
    jobId: 'job-1',
    candidateUserId: 'candidate-1',
    resumeVersionId: 'resume-1',
    profileSnapshot: {
      displayName: 'کارجوی نمونه',
      mobileE164: '+989121234567',
      occupationId: 'nurse',
      specialtyIds: ['icu'],
      serviceLineIds: ['critical-care'],
      preferredCityIds: ['tehran'],
      education: [],
      workExperience: [],
      skills: ['ICU'],
      preferredEmploymentTypes: ['full_time'],
      preferredShifts: ['rotating'],
      capturedAt: submittedAt,
    },
    status,
    hiringConfirmation: status === 'selected' ? 'pending_candidate' : 'not_applicable',
    submittedAt,
    updatedAt: submittedAt,
  };
}

function harness(initialStatus: Application['status'] = 'submitted') {
  let current: ApplicationWorkflowItem = {
    application: application(initialStatus),
    job: {
      id: 'job-1',
      organizationId: 'org-1',
      title: 'پرستار ICU',
      organizationName: 'مرکز نمونه',
      cityName: 'تهران',
    },
    statusHistory: [],
  };
  const repository: ApplicationWorkflowRepository = {
    async findJobOrganizationId(jobId) { return jobId === 'job-1' ? 'org-1' : null; },
    async listForCandidate(candidateUserId) {
      return current.application.candidateUserId === candidateUserId ? [current] : [];
    },
    async listForJob(jobId) { return current.application.jobId === jobId ? [current] : []; },
    async findWorkflowItemById(applicationId) { return current.application.id === applicationId ? current : null; },
    async transitionApplication(input) {
      if (
        current.application.id !== input.applicationId
        || current.application.status !== input.expectedStatus
        || current.application.updatedAt !== input.expectedUpdatedAt
      ) throw new OperationalError('conflict', 'stale');
      current = {
        ...current,
        application: {
          ...current.application,
          status: input.nextStatus,
          hiringConfirmation: input.hiringConfirmation,
          updatedAt: input.updatedAt,
          ...(input.withdrawnAt ? { withdrawnAt: input.withdrawnAt } : {}),
        },
        statusHistory: [...current.statusHistory, input.statusEvent],
      };
    },
    async updateHiringConfirmation(input) {
      if (
        current.application.id !== input.applicationId
        || current.application.status !== 'selected'
        || current.application.hiringConfirmation !== 'pending_candidate'
        || current.application.updatedAt !== input.expectedUpdatedAt
      ) throw new OperationalError('conflict', 'stale');
      current = {
        ...current,
        application: {
          ...current.application,
          hiringConfirmation: input.nextConfirmation,
          updatedAt: input.updatedAt,
        },
        statusHistory: [...current.statusHistory, input.statusEvent],
      };
    },
  };
  let sequence = 0;
  const ids: EntityIdProvider = { create(scope) { sequence += 1; return `${scope}-${sequence}`; } };
  return {
    service: new ApplicationWorkflowService({ repository, ids }),
    candidate: principal({ userId: 'candidate-1', role: 'candidate' }),
    employer: principal({ userId: 'employer-1', role: 'employer', organizationId: 'org-1' }),
    get current() { return current; },
  };
}

test('candidate reads only their own application history', async () => {
  const setup = harness();
  assert.equal((await setup.service.listCandidateApplications(setup.candidate))[0]?.application.id, 'application-1');
  const otherCandidate = principal({ userId: 'candidate-2', role: 'candidate' });
  assert.deepEqual(await setup.service.listCandidateApplications(otherCandidate), []);
  await assert.rejects(
    () => setup.service.listCandidateApplications(setup.employer),
    (error: unknown) => error instanceof OperationalError && error.code === 'forbidden',
  );
});

test('only an active member of the job organization reads applicants', async () => {
  const setup = harness();
  assert.equal((await setup.service.listEmployerApplicants({ principal: setup.employer, jobId: 'job-1' })).length, 1);
  const wrongOrganization = principal({ userId: 'employer-2', role: 'employer', organizationId: 'org-2' });
  const revoked = principal({ userId: 'employer-3', role: 'employer', organizationId: 'org-1', membershipStatus: 'revoked' });
  await assert.rejects(() => setup.service.listEmployerApplicants({ principal: wrongOrganization, jobId: 'job-1' }), /همان مرکز/);
  await assert.rejects(() => setup.service.listEmployerApplicants({ principal: revoked, jobId: 'job-1' }), /همان مرکز/);
  await assert.rejects(
    () => setup.service.listEmployerApplicants({ principal: setup.employer, jobId: 'missing' }),
    (error: unknown) => error instanceof OperationalError && error.code === 'not_found',
  );
});

test('employer transition appends actor-attributed history', async () => {
  const setup = harness();
  const moved = await setup.service.transitionAsEmployer({
    principal: setup.employer,
    applicationId: 'application-1',
    nextStatus: 'under_review',
    now: '2026-08-28T09:00:00.000Z',
    reason: 'بررسی اولیه کامل شد',
  });
  assert.equal(moved.application.status, 'under_review');
  assert.equal(moved.statusHistory[0]?.actorRole, 'employer');
  assert.equal(moved.statusHistory[0]?.reason, 'بررسی اولیه کامل شد');
  assert.equal(setup.current.statusHistory.length, 1);
});

test('selection waits for explicit candidate confirmation before counting as hire', async () => {
  const setup = harness('under_review');
  const selected = await setup.service.transitionAsEmployer({
    principal: setup.employer,
    applicationId: 'application-1',
    nextStatus: 'selected',
    now: '2026-08-28T09:00:00.000Z',
  });
  assert.equal(selected.application.hiringConfirmation, 'pending_candidate');
  assert.equal(countsAsConfirmedHire({ applicationStatus: 'selected', candidateConfirmation: selected.application.hiringConfirmation }), false);

  const confirmed = await setup.service.respondToSelection({
    principal: setup.candidate,
    applicationId: 'application-1',
    response: 'confirmed',
    now: '2026-08-28T09:30:00.000Z',
  });
  assert.equal(confirmed.application.hiringConfirmation, 'confirmed');
  assert.equal(confirmed.statusHistory.at(-1)?.reason, 'candidate_confirmed_hire');
  assert.equal(countsAsConfirmedHire({ applicationStatus: 'selected', candidateConfirmation: confirmed.application.hiringConfirmation }), true);
});

test('candidate withdrawal is ownership-scoped and terminal-state safe', async () => {
  const setup = harness('interview_scheduled');
  const foreignCandidate = principal({ userId: 'candidate-2', role: 'candidate' });
  await assert.rejects(
    () => setup.service.withdrawAsCandidate({ principal: foreignCandidate, applicationId: 'application-1', now: '2026-08-28T09:00:00.000Z' }),
    (error: unknown) => error instanceof OperationalError && error.code === 'forbidden',
  );
  const withdrawn = await setup.service.withdrawAsCandidate({
    principal: setup.candidate,
    applicationId: 'application-1',
    now: '2026-08-28T09:00:00.000Z',
  });
  assert.equal(withdrawn.application.status, 'withdrawn');
  assert.equal(withdrawn.application.withdrawnAt, '2026-08-28T09:00:00.000Z');
  await assert.rejects(
    () => setup.service.withdrawAsCandidate({ principal: setup.candidate, applicationId: 'application-1', now: '2026-08-28T10:00:00.000Z' }),
    (error: unknown) => error instanceof OperationalError && error.code === 'conflict',
  );
});

test('invalid or stale employer transitions never change history', async () => {
  const setup = harness('selected');
  await assert.rejects(
    () => setup.service.transitionAsEmployer({ principal: setup.employer, applicationId: 'application-1', nextStatus: 'under_review', now: '2026-08-28T09:00:00.000Z' }),
    (error: unknown) => error instanceof OperationalError && error.code === 'conflict',
  );
  assert.equal(setup.current.statusHistory.length, 0);

  const review = harness('under_review');
  await assert.rejects(
    () => review.service.transitionAsEmployer({ principal: review.employer, applicationId: 'application-1', nextStatus: 'rejected', now: '2026-08-28T09:00:00.000Z', reason: 'x'.repeat(501) }),
    /۵۰۰ نویسه/,
  );
  assert.equal(review.current.statusHistory.length, 0);
});
