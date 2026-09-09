import assert from 'node:assert/strict';
import test from 'node:test';
import {
  ApplicationEngagementService,
  type ApplicationEngagementRepository,
  type PersistedNotification,
} from '../lib/application/application-engagement-service.js';
import { OperationalError } from '../lib/application/errors.js';
import type {
  ApplicationEngagementTarget,
  ApplicationEngagementView,
  InAppNotification,
  InterviewProposalView,
} from '../lib/contracts/application-engagement.js';
import type { EntityIdProvider } from '../lib/contracts/providers.js';
import type { AuthenticatedPrincipal } from '../lib/domain/access-control.js';

const now = '2026-08-28T12:00:00.000Z';

function principal(input: {
  userId: string;
  role: 'candidate' | 'employer';
  organizationId?: string;
  membershipStatus?: 'active' | 'revoked';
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

function createHarness(initialStatus: ApplicationEngagementTarget['applicationStatus'] = 'under_review') {
  let target: ApplicationEngagementTarget = {
    applicationId: 'application-1',
    candidateUserId: 'candidate-1',
    organizationId: 'org-1',
    applicationStatus: initialStatus,
    applicationUpdatedAt: '2026-08-28T11:00:00.000Z',
  };
  const view: ApplicationEngagementView = {
    applicationId: target.applicationId,
    messages: [],
    interviewProposals: [],
    employerNotes: [],
  };
  const notifications = new Map<string, InAppNotification[]>();
  const markedRoles: string[] = [];
  const repository: ApplicationEngagementRepository = {
    async findTargetById(applicationId) {
      return applicationId === target.applicationId ? { ...target } : null;
    },
    async readEngagement(input) {
      return {
        applicationId: view.applicationId,
        messages: [...view.messages],
        interviewProposals: view.interviewProposals.map((proposal) => ({ ...proposal, options: [...proposal.options] })),
        ...(input.includeEmployerNotes ? { employerNotes: [...(view.employerNotes ?? [])] } : {}),
      };
    },
    async markMessagesRead(input) { markedRoles.push(input.readerRole); },
    async countRecentMessagesBySender(input) {
      return view.messages.filter((message) => (
        message.senderUserId === input.senderUserId && message.createdAt >= input.since
      )).length;
    },
    async listOrganizationNotificationRecipients() { return ['employer-1', 'employer-2']; },
    async addMessage(input) {
      view.messages.push(input.message);
      addNotifications(input.notifications);
    },
    async addEmployerNote(input) { view.employerNotes?.push(input.note); },
    async createInterviewProposal(input) {
      if (target.applicationStatus !== input.target.applicationStatus) throw new OperationalError('conflict', 'stale');
      view.interviewProposals.unshift(input.proposal);
      target = { ...target, applicationStatus: input.nextStatus, applicationUpdatedAt: input.proposal.createdAt };
      addNotifications([input.notification]);
    },
    async respondToInterviewProposal(input) {
      const proposal = view.interviewProposals.find((item) => item.id === input.proposalId);
      if (!proposal || proposal.status !== 'proposed') throw new OperationalError('conflict', 'stale');
      proposal.status = input.proposalStatus;
      proposal.selectedOptionId = input.optionId;
      proposal.respondedAt = input.respondedAt;
      target = { ...target, applicationStatus: input.nextStatus, applicationUpdatedAt: input.respondedAt };
      addNotifications([input.notification]);
    },
    async listNotifications(userId) { return [...(notifications.get(userId) ?? [])]; },
    async markNotificationsRead(input) {
      const current = notifications.get(input.userId) ?? [];
      let changes = 0;
      for (const item of current) {
        if (input.notificationIds.includes(item.id) && !item.readAt) {
          item.readAt = input.readAt;
          changes += 1;
        }
      }
      return changes;
    },
  };
  function addNotifications(items: PersistedNotification[]) {
    for (const item of items) {
      const current = notifications.get(item.userId) ?? [];
      const publicItem: InAppNotification = {
        id: item.id,
        type: item.type,
        title: item.title,
        body: item.body,
        entityType: item.entityType,
        entityId: item.entityId,
        readAt: item.readAt,
        createdAt: item.createdAt,
      };
      current.push(publicItem);
      notifications.set(item.userId, current);
    }
  }
  let sequence = 0;
  const ids: EntityIdProvider = { create(scope) { sequence += 1; return `${scope}-${sequence}`; } };
  return {
    service: new ApplicationEngagementService({ repository, ids }),
    candidate: principal({ userId: 'candidate-1', role: 'candidate' }),
    employer: principal({ userId: 'employer-1', role: 'employer', organizationId: 'org-1' }),
    foreignEmployer: principal({ userId: 'employer-x', role: 'employer', organizationId: 'org-x' }),
    view,
    notifications,
    markedRoles,
    get target() { return target; },
  };
}

test('engagement reads are participant-scoped and employer notes never reach candidates', async () => {
  const setup = createHarness();
  setup.view.employerNotes = [{ id: 'note-1', authorUserId: 'employer-1', body: 'یادداشت داخلی', createdAt: now }];
  const candidateView = await setup.service.read({ principal: setup.candidate, applicationId: 'application-1', now });
  assert.equal(candidateView.employerNotes, undefined);
  const employerView = await setup.service.read({ principal: setup.employer, applicationId: 'application-1', now });
  assert.equal(employerView.employerNotes?.[0]?.body, 'یادداشت داخلی');
  assert.deepEqual(setup.markedRoles, ['candidate', 'employer']);
  await assert.rejects(
    () => setup.service.read({ principal: setup.foreignEmployer, applicationId: 'application-1', now }),
    (error: unknown) => error instanceof OperationalError && error.code === 'forbidden',
  );
});

test('messages notify only the opposite application participants and close on terminal states', async () => {
  const setup = createHarness();
  const candidateView = await setup.service.sendMessage({
    principal: setup.candidate,
    applicationId: 'application-1',
    body: '  برای مصاحبه آماده‌ام.  ',
    now,
  });
  assert.equal(candidateView.messages[0]?.body, 'برای مصاحبه آماده‌ام.');
  assert.equal(setup.notifications.get('employer-1')?.[0]?.type, 'message_received');
  assert.equal(setup.notifications.get('employer-2')?.[0]?.type, 'message_received');
  await setup.service.sendMessage({
    principal: setup.employer,
    applicationId: 'application-1',
    body: 'زمان‌ها را ارسال می‌کنیم.',
    now: '2026-08-28T12:05:00.000Z',
  });
  assert.equal(setup.notifications.get('candidate-1')?.[0]?.type, 'message_received');

  const closed = createHarness('withdrawn');
  await assert.rejects(
    () => closed.service.sendMessage({ principal: closed.candidate, applicationId: 'application-1', body: 'پیام', now }),
    (error: unknown) => error instanceof OperationalError && error.code === 'conflict',
  );

  const throttled = createHarness();
  throttled.view.messages.push(...Array.from({ length: 20 }, (_, index) => ({
    id: `burst-${index}`,
    senderUserId: 'candidate-1',
    senderRole: 'candidate' as const,
    body: 'پیام پی‌درپی',
    createdAt: '2026-08-28T11:59:00.000Z',
  })));
  await assert.rejects(
    () => throttled.service.sendMessage({ principal: throttled.candidate, applicationId: 'application-1', body: 'پیام بیست‌ویکم', now }),
    (error: unknown) => error instanceof OperationalError && error.code === 'rate_limited' && error.retryAfterSeconds === 600,
  );
});

test('internal notes are employer-only, trimmed, and kept out of candidate views', async () => {
  const setup = createHarness();
  const employerView = await setup.service.addEmployerNote({
    principal: setup.employer,
    applicationId: 'application-1',
    body: '  سابقه ICU بررسی شود. ',
    now,
  });
  assert.equal(employerView.employerNotes?.[0]?.body, 'سابقه ICU بررسی شود.');
  await assert.rejects(
    () => setup.service.addEmployerNote({ principal: setup.candidate, applicationId: 'application-1', body: 'نباید ثبت شود', now }),
    (error: unknown) => error instanceof OperationalError && error.code === 'forbidden',
  );
  const candidateView = await setup.service.read({ principal: setup.candidate, applicationId: 'application-1', now });
  assert.equal(candidateView.employerNotes, undefined);
});

test('employer proposes two or three normalized future interview times and candidate is notified', async () => {
  const setup = createHarness('under_review');
  const result = await setup.service.proposeInterview({
    principal: setup.employer,
    applicationId: 'application-1',
    proposal: {
      method: 'in_person',
      locationLabel: 'شعبه ونک',
      options: [
        { startsAt: '2026-08-30T09:00:00+03:30', endsAt: '2026-08-30T09:45:00+03:30' },
        { startsAt: '2026-08-29T15:00:00+03:30', endsAt: '2026-08-29T16:00:00+03:30' },
      ],
    },
    now,
  });
  assert.equal(setup.target.applicationStatus, 'interview_proposed');
  assert.equal(result.interviewProposals[0]?.options.length, 2);
  assert.ok((result.interviewProposals[0]?.options[0]?.startsAt ?? '') < (result.interviewProposals[0]?.options[1]?.startsAt ?? ''));
  assert.equal(setup.notifications.get('candidate-1')?.[0]?.type, 'interview_proposed');

  const invalid = createHarness('under_review');
  await assert.rejects(
    () => invalid.service.proposeInterview({
      principal: invalid.employer,
      applicationId: 'application-1',
      proposal: { method: 'in_person', options: [{ startsAt: '2026-08-30T09:00:00Z', endsAt: '2026-08-30T10:00:00Z' }] },
      now,
    }),
    (error: unknown) => error instanceof OperationalError && error.code === 'validation_error',
  );
});

test('candidate selects one offered time or declines without exposing control to another user', async () => {
  const setup = createHarness('under_review');
  const proposed = await setup.service.proposeInterview({
    principal: setup.employer,
    applicationId: 'application-1',
    proposal: {
      method: 'video',
      options: [
        { startsAt: '2026-08-29T12:00:00Z', endsAt: '2026-08-29T12:30:00Z' },
        { startsAt: '2026-08-30T12:00:00Z', endsAt: '2026-08-30T12:30:00Z' },
      ],
    },
    now,
  });
  const proposal = proposed.interviewProposals[0] as InterviewProposalView;
  const selected = await setup.service.respondToInterview({
    principal: setup.candidate,
    applicationId: 'application-1',
    proposalId: proposal.id,
    response: { action: 'select', optionId: proposal.options[1]?.id },
    now: '2026-08-28T12:10:00.000Z',
  });
  assert.equal(setup.target.applicationStatus, 'interview_scheduled');
  assert.equal(selected.interviewProposals[0]?.status, 'scheduled');
  assert.equal(setup.notifications.get('employer-1')?.at(-1)?.type, 'interview_scheduled');

  await assert.rejects(
    () => setup.service.respondToInterview({
      principal: principal({ userId: 'candidate-x', role: 'candidate' }),
      applicationId: 'application-1',
      proposalId: proposal.id,
      response: { action: 'decline' },
      now: '2026-08-28T12:20:00.000Z',
    }),
    (error: unknown) => error instanceof OperationalError && error.code === 'forbidden',
  );
});

test('notification reads are owner-scoped and mark only requested unread items', async () => {
  const setup = createHarness();
  await setup.service.sendMessage({ principal: setup.employer, applicationId: 'application-1', body: 'پیام تازه', now });
  const before = await setup.service.listNotifications(setup.candidate);
  assert.equal(before.length, 1);
  assert.equal(before[0]?.readAt, undefined);
  const after = await setup.service.markNotificationsRead({
    principal: setup.candidate,
    notificationIds: [before[0]!.id],
    now: '2026-08-28T12:30:00.000Z',
  });
  assert.equal(after[0]?.readAt, '2026-08-28T12:30:00.000Z');
  assert.deepEqual(await setup.service.listNotifications(setup.employer), []);
});
