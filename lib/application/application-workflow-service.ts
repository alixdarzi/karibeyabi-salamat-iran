import type { UpdateEmployerApplicationBody } from '../contracts/api-v1.js';
import type {
  ApplicationWorkflowItem,
  ApplicationWorkflowRepository,
  EntityIdProvider,
} from '../contracts/providers.js';
import {
  canEnterPortal,
  canManageOrganization,
  type AuthenticatedPrincipal,
} from '../domain/access-control.js';
import type { Application, StatusEvent } from '../domain/model.js';
import { canTransitionApplication } from '../domain/policy.js';
import { OperationalError } from './errors.js';

type EmployerApplicationTarget = UpdateEmployerApplicationBody['status'];
type CandidateSelectionResponse = 'confirmed' | 'declined';

const employerTargets = new Set<EmployerApplicationTarget>([
  'viewed',
  'under_review',
  'interview_proposed',
  'interview_scheduled',
  'selected',
  'rejected',
]);

export interface ApplicationWorkflowDependencies {
  repository: ApplicationWorkflowRepository;
  ids: EntityIdProvider;
}

function normalizedReason(value: string | undefined, fallback: string): string {
  const reason = value?.trim() || fallback;
  if (reason.length > 500) {
    throw new OperationalError('validation_error', 'دلیل تغییر وضعیت نباید بیشتر از ۵۰۰ نویسه باشد.');
  }
  return reason;
}

function withEvent(
  item: ApplicationWorkflowItem,
  application: Application,
  statusEvent: StatusEvent,
): ApplicationWorkflowItem {
  return {
    ...item,
    application,
    statusHistory: [...item.statusHistory, statusEvent],
  };
}

export class ApplicationWorkflowService {
  constructor(private readonly dependencies: ApplicationWorkflowDependencies) {}

  async listCandidateApplications(principal: AuthenticatedPrincipal): Promise<ApplicationWorkflowItem[]> {
    if (!canEnterPortal(principal, 'candidate')) {
      throw new OperationalError('forbidden', 'دسترسی به درخواست‌های کارجو مجاز نیست.');
    }
    return this.dependencies.repository.listForCandidate(principal.userId);
  }

  async listEmployerApplicants(input: {
    principal: AuthenticatedPrincipal;
    jobId: string;
  }): Promise<ApplicationWorkflowItem[]> {
    const organizationId = await this.dependencies.repository.findJobOrganizationId(input.jobId);
    if (!organizationId) throw new OperationalError('not_found', 'آگهی پیدا نشد.');
    if (!canManageOrganization({ principal: input.principal, organizationId, action: 'review_applicants' })) {
      throw new OperationalError('forbidden', 'فقط عضو فعال همان مرکز می‌تواند متقاضیان این آگهی را ببیند.');
    }
    return this.dependencies.repository.listForJob(input.jobId);
  }

  async transitionAsEmployer(input: {
    principal: AuthenticatedPrincipal;
    applicationId: string;
    nextStatus: EmployerApplicationTarget;
    now: string;
    reason?: string;
  }): Promise<ApplicationWorkflowItem> {
    if (!employerTargets.has(input.nextStatus)) {
      throw new OperationalError('validation_error', 'مرحله درخواستی برای کارفرما معتبر نیست.');
    }
    const item = await this.requireWorkflowItem(input.applicationId);
    if (!canManageOrganization({
      principal: input.principal,
      organizationId: item.job.organizationId,
      action: 'review_applicants',
    })) {
      throw new OperationalError('forbidden', 'تغییر مرحله فقط برای عضو فعال همان مرکز مجاز است.');
    }
    if (!canTransitionApplication(item.application.status, input.nextStatus)) {
      throw new OperationalError('conflict', 'این جابه‌جایی با وضعیت فعلی درخواست سازگار نیست.');
    }

    const statusEvent: StatusEvent = {
      id: this.dependencies.ids.create('status_event'),
      applicationId: item.application.id,
      fromStatus: item.application.status,
      toStatus: input.nextStatus,
      actorUserId: input.principal.userId,
      actorRole: 'employer',
      reason: normalizedReason(input.reason, 'employer_status_change'),
      createdAt: input.now,
    };
    const hiringConfirmation = input.nextStatus === 'selected' ? 'pending_candidate' : 'not_applicable';
    await this.dependencies.repository.transitionApplication({
      applicationId: item.application.id,
      expectedStatus: item.application.status,
      expectedUpdatedAt: item.application.updatedAt,
      nextStatus: input.nextStatus,
      hiringConfirmation,
      updatedAt: input.now,
      statusEvent,
    });

    return withEvent(item, {
      ...item.application,
      status: input.nextStatus,
      hiringConfirmation,
      updatedAt: input.now,
    }, statusEvent);
  }

  async withdrawAsCandidate(input: {
    principal: AuthenticatedPrincipal;
    applicationId: string;
    now: string;
    reason?: string;
  }): Promise<ApplicationWorkflowItem> {
    if (!canEnterPortal(input.principal, 'candidate')) {
      throw new OperationalError('forbidden', 'انصراف فقط برای کارجوی فعال مجاز است.');
    }
    const item = await this.requireWorkflowItem(input.applicationId);
    if (item.application.candidateUserId !== input.principal.userId) {
      throw new OperationalError('forbidden', 'فقط صاحب درخواست می‌تواند انصراف دهد.');
    }
    if (!canTransitionApplication(item.application.status, 'withdrawn')) {
      throw new OperationalError('conflict', 'درخواست در این مرحله قابل انصراف نیست.');
    }

    const statusEvent: StatusEvent = {
      id: this.dependencies.ids.create('status_event'),
      applicationId: item.application.id,
      fromStatus: item.application.status,
      toStatus: 'withdrawn',
      actorUserId: input.principal.userId,
      actorRole: 'candidate',
      reason: normalizedReason(input.reason, 'candidate_withdrawal'),
      createdAt: input.now,
    };
    await this.dependencies.repository.transitionApplication({
      applicationId: item.application.id,
      expectedStatus: item.application.status,
      expectedUpdatedAt: item.application.updatedAt,
      nextStatus: 'withdrawn',
      hiringConfirmation: 'not_applicable',
      updatedAt: input.now,
      withdrawnAt: input.now,
      statusEvent,
    });

    return withEvent(item, {
      ...item.application,
      status: 'withdrawn',
      hiringConfirmation: 'not_applicable',
      updatedAt: input.now,
      withdrawnAt: input.now,
    }, statusEvent);
  }

  async respondToSelection(input: {
    principal: AuthenticatedPrincipal;
    applicationId: string;
    response: CandidateSelectionResponse;
    now: string;
    reason?: string;
  }): Promise<ApplicationWorkflowItem> {
    if (!canEnterPortal(input.principal, 'candidate')) {
      throw new OperationalError('forbidden', 'تأیید نتیجه فقط برای کارجوی فعال مجاز است.');
    }
    const item = await this.requireWorkflowItem(input.applicationId);
    if (item.application.candidateUserId !== input.principal.userId) {
      throw new OperationalError('forbidden', 'فقط صاحب درخواست می‌تواند نتیجه انتخاب را تأیید کند.');
    }
    if (item.application.status !== 'selected' || item.application.hiringConfirmation !== 'pending_candidate') {
      throw new OperationalError('conflict', 'این درخواست منتظر تأیید نتیجه استخدام نیست.');
    }

    const statusEvent: StatusEvent = {
      id: this.dependencies.ids.create('status_event'),
      applicationId: item.application.id,
      fromStatus: 'selected',
      toStatus: 'selected',
      actorUserId: input.principal.userId,
      actorRole: 'candidate',
      reason: normalizedReason(
        input.reason,
        input.response === 'confirmed' ? 'candidate_confirmed_hire' : 'candidate_declined_hire',
      ),
      createdAt: input.now,
    };
    await this.dependencies.repository.updateHiringConfirmation({
      applicationId: item.application.id,
      expectedUpdatedAt: item.application.updatedAt,
      nextConfirmation: input.response,
      updatedAt: input.now,
      statusEvent,
    });

    return withEvent(item, {
      ...item.application,
      hiringConfirmation: input.response,
      updatedAt: input.now,
    }, statusEvent);
  }

  private async requireWorkflowItem(applicationId: string): Promise<ApplicationWorkflowItem> {
    const item = await this.dependencies.repository.findWorkflowItemById(applicationId);
    if (!item) throw new OperationalError('not_found', 'درخواست پیدا نشد.');
    return item;
  }
}
