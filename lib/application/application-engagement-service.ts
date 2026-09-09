import type {
  ApplicationEngagementTarget,
  ApplicationEngagementView,
  CreateInterviewProposalBody,
  EmployerApplicationNote,
  EngagementActorRole,
  EngagementMessage,
  InAppNotification,
  InterviewOptionView,
  InterviewProposalView,
  RespondToInterviewProposalBody,
} from '../contracts/application-engagement.js';
import type { EntityIdProvider } from '../contracts/providers.js';
import {
  canEnterPortal,
  canManageOrganization,
  type AuthenticatedPrincipal,
} from '../domain/access-control.js';
import type { ApplicationStatus, StatusEvent } from '../domain/model.js';
import { canTransitionApplication } from '../domain/policy.js';
import { OperationalError } from './errors.js';

export type PersistedNotification = InAppNotification & { userId: string };

export interface ApplicationEngagementRepository {
  findTargetById(applicationId: string): Promise<ApplicationEngagementTarget | null>;
  readEngagement(input: { applicationId: string; includeEmployerNotes: boolean }): Promise<ApplicationEngagementView>;
  markMessagesRead(input: { applicationId: string; readerRole: EngagementActorRole; readAt: string }): Promise<void>;
  countRecentMessagesBySender(input: { applicationId: string; senderUserId: string; since: string }): Promise<number>;
  listOrganizationNotificationRecipients(organizationId: string): Promise<string[]>;
  addMessage(input: {
    conversationId: string;
    applicationId: string;
    organizationId: string;
    candidateUserId: string;
    message: EngagementMessage;
    notifications: PersistedNotification[];
  }): Promise<void>;
  addEmployerNote(input: { applicationId: string; organizationId: string; note: EmployerApplicationNote }): Promise<void>;
  createInterviewProposal(input: {
    target: ApplicationEngagementTarget;
    proposal: InterviewProposalView;
    nextStatus: 'interview_proposed';
    statusEvent: StatusEvent;
    notification: PersistedNotification;
  }): Promise<void>;
  respondToInterviewProposal(input: {
    target: ApplicationEngagementTarget;
    proposalId: string;
    optionId?: string;
    proposalStatus: 'scheduled' | 'declined';
    nextStatus: 'interview_scheduled' | 'under_review';
    respondedAt: string;
    statusEvent: StatusEvent;
    notification: PersistedNotification;
  }): Promise<void>;
  listNotifications(userId: string): Promise<InAppNotification[]>;
  markNotificationsRead(input: { userId: string; notificationIds: string[]; readAt: string }): Promise<number>;
}

export interface ApplicationEngagementDependencies {
  repository: ApplicationEngagementRepository;
  ids: EntityIdProvider;
}

const terminalMessagingStatuses = new Set<ApplicationStatus>(['rejected', 'withdrawn']);
const proposalSourceStatuses = new Set<ApplicationStatus>(['viewed', 'under_review']);
const maximumInterviewAdvanceMs = 90 * 24 * 60 * 60 * 1000;
const minimumInterviewDurationMs = 15 * 60 * 1000;
const maximumInterviewDurationMs = 4 * 60 * 60 * 1000;

function normalizeBody(value: string, label: string): string {
  const body = value.trim();
  if (!body) throw new OperationalError('validation_error', `${label} نمی‌تواند خالی باشد.`);
  if (body.length > 2000) {
    throw new OperationalError('validation_error', `${label} نباید بیشتر از ۲۰۰۰ نویسه باشد.`);
  }
  return body;
}

function normalizeLocation(value: string | undefined, required: boolean): string | undefined {
  const location = value?.trim();
  if (required && !location) {
    throw new OperationalError('validation_error', 'محل مصاحبه حضوری باید مشخص شود.');
  }
  if (location && location.length > 160) {
    throw new OperationalError('validation_error', 'توضیح محل مصاحبه نباید بیشتر از ۱۶۰ نویسه باشد.');
  }
  return location || undefined;
}

function normalizedInterviewOptions(
  options: CreateInterviewProposalBody['options'],
  now: string,
  ids: EntityIdProvider,
): InterviewOptionView[] {
  if (!Array.isArray(options) || options.length < 2 || options.length > 3) {
    throw new OperationalError('validation_error', 'برای مصاحبه باید دو یا سه زمان پیشنهاد شود.');
  }
  const nowMs = Date.parse(now);
  const starts = new Set<number>();
  return options.map((option) => {
    const startsAtMs = Date.parse(option.startsAt);
    const endsAtMs = Date.parse(option.endsAt);
    if (!Number.isFinite(startsAtMs) || !Number.isFinite(endsAtMs)) {
      throw new OperationalError('validation_error', 'زمان پیشنهادی مصاحبه معتبر نیست.');
    }
    if (startsAtMs <= nowMs || startsAtMs > nowMs + maximumInterviewAdvanceMs) {
      throw new OperationalError('validation_error', 'زمان مصاحبه باید در ۹۰ روز آینده باشد.');
    }
    const duration = endsAtMs - startsAtMs;
    if (duration < minimumInterviewDurationMs || duration > maximumInterviewDurationMs) {
      throw new OperationalError('validation_error', 'مدت مصاحبه باید بین ۱۵ دقیقه تا چهار ساعت باشد.');
    }
    if (starts.has(startsAtMs)) {
      throw new OperationalError('validation_error', 'زمان‌های پیشنهادی نباید تکراری باشند.');
    }
    starts.add(startsAtMs);
    return {
      id: ids.create('interview_option'),
      startsAt: new Date(startsAtMs).toISOString(),
      endsAt: new Date(endsAtMs).toISOString(),
    };
  }).sort((left, right) => left.startsAt.localeCompare(right.startsAt));
}

function notification(input: {
  id: string;
  userId: string;
  type: InAppNotification['type'];
  title: string;
  body: string;
  applicationId: string;
  createdAt: string;
}): PersistedNotification {
  return {
    id: input.id,
    userId: input.userId,
    type: input.type,
    title: input.title,
    body: input.body,
    entityType: 'application',
    entityId: input.applicationId,
    createdAt: input.createdAt,
  };
}

export class ApplicationEngagementService {
  constructor(private readonly dependencies: ApplicationEngagementDependencies) {}

  async read(input: {
    principal: AuthenticatedPrincipal;
    applicationId: string;
    now: string;
  }): Promise<ApplicationEngagementView> {
    const target = await this.requireTarget(input.applicationId);
    const role = this.resolveRole(input.principal, target);
    await this.dependencies.repository.markMessagesRead({
      applicationId: target.applicationId,
      readerRole: role,
      readAt: input.now,
    });
    return this.dependencies.repository.readEngagement({
      applicationId: target.applicationId,
      includeEmployerNotes: role === 'employer',
    });
  }

  async sendMessage(input: {
    principal: AuthenticatedPrincipal;
    applicationId: string;
    body: string;
    now: string;
  }): Promise<ApplicationEngagementView> {
    const target = await this.requireTarget(input.applicationId);
    const role = this.resolveRole(input.principal, target);
    if (terminalMessagingStatuses.has(target.applicationStatus)) {
      throw new OperationalError('conflict', 'گفت‌وگو پس از رد یا انصراف فقط خواندنی است.');
    }
    const body = normalizeBody(input.body, 'پیام');
    const sentRecently = await this.dependencies.repository.countRecentMessagesBySender({
      applicationId: target.applicationId,
      senderUserId: input.principal.userId,
      since: new Date(Date.parse(input.now) - 10 * 60 * 1000).toISOString(),
    });
    if (sentRecently >= 20) {
      throw new OperationalError('rate_limited', 'تعداد پیام‌های پی‌درپی زیاد است؛ کمی بعد دوباره تلاش کنید.', 600);
    }
    const recipientIds = role === 'candidate'
      ? await this.dependencies.repository.listOrganizationNotificationRecipients(target.organizationId)
      : [target.candidateUserId];
    const notifications = [...new Set(recipientIds)]
      .filter((userId) => userId !== input.principal.userId)
      .map((userId) => notification({
        id: this.dependencies.ids.create('notification'),
        userId,
        type: 'message_received',
        title: 'پیام جدید درباره درخواست',
        body: 'یک پیام تازه در گفت‌وگوی همین درخواست دارید.',
        applicationId: target.applicationId,
        createdAt: input.now,
      }));
    const message: EngagementMessage = {
      id: this.dependencies.ids.create('message'),
      senderUserId: input.principal.userId,
      senderRole: role,
      body,
      createdAt: input.now,
    };
    await this.dependencies.repository.addMessage({
      conversationId: this.dependencies.ids.create('conversation'),
      applicationId: target.applicationId,
      organizationId: target.organizationId,
      candidateUserId: target.candidateUserId,
      message,
      notifications,
    });
    return this.dependencies.repository.readEngagement({
      applicationId: target.applicationId,
      includeEmployerNotes: role === 'employer',
    });
  }

  async addEmployerNote(input: {
    principal: AuthenticatedPrincipal;
    applicationId: string;
    body: string;
    now: string;
  }): Promise<ApplicationEngagementView> {
    const target = await this.requireTarget(input.applicationId);
    const role = this.resolveRole(input.principal, target);
    if (role !== 'employer') {
      throw new OperationalError('forbidden', 'یادداشت داخلی فقط برای اعضای استخدام همان مرکز است.');
    }
    await this.dependencies.repository.addEmployerNote({
      applicationId: target.applicationId,
      organizationId: target.organizationId,
      note: {
        id: this.dependencies.ids.create('employer_note'),
        authorUserId: input.principal.userId,
        body: normalizeBody(input.body, 'یادداشت'),
        createdAt: input.now,
      },
    });
    return this.dependencies.repository.readEngagement({
      applicationId: target.applicationId,
      includeEmployerNotes: true,
    });
  }

  async proposeInterview(input: {
    principal: AuthenticatedPrincipal;
    applicationId: string;
    proposal: CreateInterviewProposalBody;
    now: string;
  }): Promise<ApplicationEngagementView> {
    const target = await this.requireTarget(input.applicationId);
    const role = this.resolveRole(input.principal, target);
    if (role !== 'employer') {
      throw new OperationalError('forbidden', 'پیشنهاد مصاحبه فقط برای عضو فعال همان مرکز مجاز است.');
    }
    if (!proposalSourceStatuses.has(target.applicationStatus) || !canTransitionApplication(target.applicationStatus, 'interview_proposed')) {
      throw new OperationalError('conflict', 'درخواست باید ابتدا دیده یا در حال بررسی باشد.');
    }
    if (!['in_person', 'phone', 'video'].includes(input.proposal.method)) {
      throw new OperationalError('validation_error', 'روش مصاحبه معتبر نیست.');
    }
    const proposal: InterviewProposalView = {
      id: this.dependencies.ids.create('interview_proposal'),
      proposedByUserId: input.principal.userId,
      method: input.proposal.method,
      locationLabel: normalizeLocation(input.proposal.locationLabel, input.proposal.method === 'in_person'),
      options: normalizedInterviewOptions(input.proposal.options, input.now, this.dependencies.ids),
      status: 'proposed',
      createdAt: input.now,
    };
    const statusEvent: StatusEvent = {
      id: this.dependencies.ids.create('status_event'),
      applicationId: target.applicationId,
      fromStatus: target.applicationStatus,
      toStatus: 'interview_proposed',
      actorUserId: input.principal.userId,
      actorRole: 'employer',
      reason: 'interview_times_proposed',
      createdAt: input.now,
    };
    await this.dependencies.repository.createInterviewProposal({
      target,
      proposal,
      nextStatus: 'interview_proposed',
      statusEvent,
      notification: notification({
        id: this.dependencies.ids.create('notification'),
        userId: target.candidateUserId,
        type: 'interview_proposed',
        title: 'پیشنهاد زمان مصاحبه',
        body: 'مرکز دو یا سه زمان برای مصاحبه پیشنهاد کرده است.',
        applicationId: target.applicationId,
        createdAt: input.now,
      }),
    });
    return this.dependencies.repository.readEngagement({
      applicationId: target.applicationId,
      includeEmployerNotes: true,
    });
  }

  async respondToInterview(input: {
    principal: AuthenticatedPrincipal;
    applicationId: string;
    proposalId: string;
    response: RespondToInterviewProposalBody;
    now: string;
  }): Promise<ApplicationEngagementView> {
    const target = await this.requireTarget(input.applicationId);
    const role = this.resolveRole(input.principal, target);
    if (role !== 'candidate') {
      throw new OperationalError('forbidden', 'پاسخ به زمان مصاحبه فقط برای صاحب درخواست مجاز است.');
    }
    if (target.applicationStatus !== 'interview_proposed') {
      throw new OperationalError('conflict', 'این درخواست منتظر انتخاب زمان مصاحبه نیست.');
    }
    const current = await this.dependencies.repository.readEngagement({
      applicationId: target.applicationId,
      includeEmployerNotes: false,
    });
    const proposal = current.interviewProposals.find((item) => item.id === input.proposalId);
    if (!proposal || proposal.status !== 'proposed') {
      throw new OperationalError('not_found', 'پیشنهاد فعال مصاحبه پیدا نشد.');
    }
    if (!['select', 'decline'].includes(input.response.action)) {
      throw new OperationalError('validation_error', 'پاسخ مصاحبه معتبر نیست.');
    }
    const selected = input.response.action === 'select';
    if (selected && (!input.response.optionId || !proposal.options.some((option) => option.id === input.response.optionId))) {
      throw new OperationalError('validation_error', 'یکی از زمان‌های پیشنهادی باید انتخاب شود.');
    }
    const nextStatus = selected ? 'interview_scheduled' : 'under_review';
    if (!canTransitionApplication(target.applicationStatus, nextStatus)) {
      throw new OperationalError('conflict', 'این پاسخ با مرحله فعلی درخواست سازگار نیست.');
    }
    const statusEvent: StatusEvent = {
      id: this.dependencies.ids.create('status_event'),
      applicationId: target.applicationId,
      fromStatus: target.applicationStatus,
      toStatus: nextStatus,
      actorUserId: input.principal.userId,
      actorRole: 'candidate',
      reason: selected ? 'candidate_selected_interview_time' : 'candidate_declined_interview_times',
      createdAt: input.now,
    };
    await this.dependencies.repository.respondToInterviewProposal({
      target,
      proposalId: proposal.id,
      optionId: selected ? input.response.optionId : undefined,
      proposalStatus: selected ? 'scheduled' : 'declined',
      nextStatus,
      respondedAt: input.now,
      statusEvent,
      notification: notification({
        id: this.dependencies.ids.create('notification'),
        userId: proposal.proposedByUserId,
        type: selected ? 'interview_scheduled' : 'interview_declined',
        title: selected ? 'زمان مصاحبه انتخاب شد' : 'زمان‌های مصاحبه پذیرفته نشد',
        body: selected
          ? 'کارجو یکی از زمان‌های پیشنهادی را انتخاب کرده است.'
          : 'کارجو هیچ‌یک از زمان‌های پیشنهادی را انتخاب نکرد.',
        applicationId: target.applicationId,
        createdAt: input.now,
      }),
    });
    return this.dependencies.repository.readEngagement({
      applicationId: target.applicationId,
      includeEmployerNotes: false,
    });
  }

  async listNotifications(principal: AuthenticatedPrincipal): Promise<InAppNotification[]> {
    if (principal.accountStatus !== 'active') {
      throw new OperationalError('forbidden', 'مرکز اعلان برای این حساب در دسترس نیست.');
    }
    return this.dependencies.repository.listNotifications(principal.userId);
  }

  async markNotificationsRead(input: {
    principal: AuthenticatedPrincipal;
    notificationIds: string[];
    now: string;
  }): Promise<InAppNotification[]> {
    if (input.principal.accountStatus !== 'active') {
      throw new OperationalError('forbidden', 'مرکز اعلان برای این حساب در دسترس نیست.');
    }
    const ids = [...new Set(input.notificationIds)];
    if (ids.length === 0 || ids.length > 50 || ids.some((id) => typeof id !== 'string' || !id.trim())) {
      throw new OperationalError('validation_error', 'فهرست اعلان‌ها معتبر نیست.');
    }
    await this.dependencies.repository.markNotificationsRead({
      userId: input.principal.userId,
      notificationIds: ids,
      readAt: input.now,
    });
    return this.listNotifications(input.principal);
  }

  private async requireTarget(applicationId: string): Promise<ApplicationEngagementTarget> {
    if (!applicationId.trim()) throw new OperationalError('validation_error', 'شناسه درخواست معتبر نیست.');
    const target = await this.dependencies.repository.findTargetById(applicationId);
    if (!target) throw new OperationalError('not_found', 'درخواست پیدا نشد.');
    return target;
  }

  private resolveRole(
    principal: AuthenticatedPrincipal,
    target: ApplicationEngagementTarget,
  ): EngagementActorRole {
    if (target.candidateUserId === principal.userId && canEnterPortal(principal, 'candidate')) {
      return 'candidate';
    }
    if (canManageOrganization({
      principal,
      organizationId: target.organizationId,
      action: 'review_applicants',
    })) {
      return 'employer';
    }
    throw new OperationalError('forbidden', 'دسترسی به ارتباطات این درخواست مجاز نیست.');
  }
}
