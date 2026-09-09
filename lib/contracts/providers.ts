import type {
  Application,
  ApplicationAnswer,
  CandidateProfile,
  EntityId,
  IsoDateTime,
  JobStatus,
  JobQuestion,
  PrivateFile,
  PrivateFilePurpose,
  ResumeVersion,
  StatusEvent,
  User,
} from '../domain/model.js';
import type {
  CreateEmployerBranchBody,
  CreateEmployerJobBody,
  CreateEmployerOrganizationBody,
  EmployerBranchView,
  EmployerJobView,
  EmployerWorkspace,
  UpdateEmployerOrganizationBody,
} from './employer-workspace.js';
import type {
  AdminAuditLogView,
  AdminEntitlementType,
  AdminEntitlementView,
  AdminJobAction,
  AdminJobQueueItem,
  AdminOperationsWorkspace,
  AdminOrganizationAction,
  AdminOrganizationQueueItem,
} from './admin-operations.js';

export interface RequestContext {
  requestId: string;
  ipHash: string;
  userAgentHash?: string;
  now: IsoDateTime;
}

export interface OtpChallenge {
  id: EntityId;
  mobileE164: string;
  codeHash: string;
  createdAt: IsoDateTime;
  expiresAt: IsoDateTime;
  nextSendAt: IsoDateTime;
  failedAttempts: number;
  consumedAt?: IsoDateTime;
}

export interface Session {
  id: EntityId;
  userId: EntityId;
  tokenHash: string;
  expiresAt: IsoDateTime;
  revokedAt?: IsoDateTime;
}

export interface SessionPrincipalRecord {
  session: Session;
  user: User;
  staffRoles: Array<'admin' | 'moderator' | 'support'>;
  organizationMemberships: Array<{
    organizationId: EntityId;
    role: 'owner' | 'recruiter';
    status: 'invited' | 'active' | 'revoked';
  }>;
}

export interface SessionPrincipalRepository {
  findBySessionTokenHash(tokenHash: string): Promise<SessionPrincipalRecord | null>;
  revokeSession(sessionId: EntityId, revokedAt: IsoDateTime): Promise<boolean>;
}

export interface AuthRepository {
  findUserByMobile(mobileE164: string): Promise<User | null>;
  createUser(mobileE164: string): Promise<User>;
  createOtpChallenge(challenge: OtpChallenge): Promise<void>;
  getOtpChallenge(id: EntityId): Promise<OtpChallenge | null>;
  updateOtpChallenge(challenge: OtpChallenge): Promise<void>;
  consumeOtpChallenge(id: EntityId, consumedAt: IsoDateTime): Promise<boolean>;
  incrementOtpFailedAttempts(id: EntityId): Promise<number>;
  createSession(session: Session): Promise<void>;
  getSessionByTokenHash(tokenHash: string): Promise<Session | null>;
  revokeSession(sessionId: EntityId, revokedAt: IsoDateTime): Promise<void>;
}

export interface SecretProvider {
  randomNumericCode(length: number): Promise<string>;
  randomOpaqueToken(bytes: number): Promise<string>;
  hashSecret(value: string): Promise<string>;
  verifySecret(value: string, expectedHash: string): Promise<boolean>;
}

export interface SmsProvider {
  sendTemplate(input: {
    toMobileE164: string;
    template: 'login_otp' | 'interview_invitation' | 'important_status_change';
    variables: Record<string, string>;
    idempotencyKey: string;
  }): Promise<{ providerMessageId: string; acceptedAt: IsoDateTime }>;
}

export interface RateLimiter {
  consume(input: {
    scope: 'otp_mobile' | 'otp_ip' | 'login_attempt' | 'file_upload';
    keyHash: string;
    limit: number;
    windowSeconds: number;
  }): Promise<{ allowed: boolean; remaining: number; retryAfterSeconds?: number }>;
}

export interface PrivateFileStore {
  createUploadTicket(input: {
    fileId: EntityId;
    ownerUserId: EntityId;
    purpose: PrivateFilePurpose;
    contentType: string;
    sizeBytes: number;
    expiresInSeconds: number;
  }): Promise<{ uploadUrl: string; objectKey: string; expiresAt: IsoDateTime }>;
  createDownloadTicket(input: {
    file: PrivateFile;
    viewerUserId: EntityId;
    expiresInSeconds: number;
  }): Promise<{ downloadUrl: string; expiresAt: IsoDateTime }>;
  deleteObject(objectKey: string): Promise<void>;
}

export interface PrivateFileRepository {
  create(file: PrivateFile): Promise<void>;
  findById(id: EntityId): Promise<PrivateFile | null>;
  updateScanStatus(
    id: EntityId,
    status: PrivateFile['scanStatus'],
    scannerReference?: string,
  ): Promise<void>;
}

export interface PrivateFileAccessPolicy {
  canDownload(input: {
    file: PrivateFile;
    viewerUserId: EntityId;
    contextEntityType?: string;
    contextEntityId?: EntityId;
  }): Promise<boolean>;
}

export interface FileAccessWriter {
  append(input: {
    fileId: EntityId;
    viewerUserId: EntityId;
    action: 'upload_ticket_created' | 'download_ticket_created' | 'deleted';
    contextEntityType?: string;
    contextEntityId?: EntityId;
    occurredAt: IsoDateTime;
  }): Promise<void>;
}

export interface MalwareScanner {
  scan(input: { objectKey: string; contentType: string; sizeBytes: number }): Promise<{
    status: 'clean' | 'blocked' | 'failed';
    scannerReference?: string;
  }>;
}

export interface ApplicationRepository {
  findByJobAndCandidate(jobId: EntityId, candidateUserId: EntityId): Promise<Application | null>;
  createSubmission(input: {
    application: Application;
    answers: ApplicationAnswer[];
    initialStatusEvent: StatusEvent;
  }): Promise<void>;
}

export interface ApplicationWorkflowItem {
  application: Application;
  job: {
    id: EntityId;
    organizationId: EntityId;
    title: string;
    organizationName: string;
    cityName: string;
  };
  statusHistory: StatusEvent[];
}

export interface ApplicationWorkflowRepository {
  findJobOrganizationId(jobId: EntityId): Promise<EntityId | null>;
  listForCandidate(candidateUserId: EntityId): Promise<ApplicationWorkflowItem[]>;
  listForJob(jobId: EntityId): Promise<ApplicationWorkflowItem[]>;
  findWorkflowItemById(applicationId: EntityId): Promise<ApplicationWorkflowItem | null>;
  transitionApplication(input: {
    applicationId: EntityId;
    expectedStatus: Application['status'];
    expectedUpdatedAt: IsoDateTime;
    nextStatus: Application['status'];
    hiringConfirmation: Application['hiringConfirmation'];
    updatedAt: IsoDateTime;
    withdrawnAt?: IsoDateTime;
    statusEvent: StatusEvent;
  }): Promise<void>;
  updateHiringConfirmation(input: {
    applicationId: EntityId;
    expectedUpdatedAt: IsoDateTime;
    nextConfirmation: 'confirmed' | 'declined';
    updatedAt: IsoDateTime;
    statusEvent: StatusEvent;
  }): Promise<void>;
}

export interface ApplicationSubmissionReader {
  findUserById(userId: EntityId): Promise<User | null>;
  findCandidateProfileByUserId(userId: EntityId): Promise<CandidateProfile | null>;
  findResumeVersionById(resumeVersionId: EntityId): Promise<ResumeVersion | null>;
  findJobById(jobId: EntityId): Promise<{ id: EntityId; status: JobStatus; expiresAt?: IsoDateTime } | null>;
  listJobQuestions(jobId: EntityId): Promise<JobQuestion[]>;
}

export interface CandidateProfileRepository {
  findCandidateProfileByUserId(userId: EntityId): Promise<CandidateProfile | null>;
  findCurrentResumeVersion(candidateProfileId: EntityId): Promise<ResumeVersion | null>;
  saveCandidateProfile(profile: CandidateProfile): Promise<void>;
}

export interface PrivateUploadTicket {
  id: EntityId;
  fileId: EntityId;
  ownerUserId: EntityId;
  tokenHash: string;
  createdAt: IsoDateTime;
  expiresAt: IsoDateTime;
  consumedAt?: IsoDateTime;
}

export interface ResumeUploadRepository {
  countActiveUploadTickets(ownerUserId: EntityId, now: IsoDateTime): Promise<number>;
  createUploadTicket(input: { file: PrivateFile; ticket: PrivateUploadTicket }): Promise<void>;
  findUploadTicketByTokenHash(tokenHash: string): Promise<PrivateUploadTicket | null>;
  claimUploadTicket(ticketId: EntityId, claimedAt: IsoDateTime): Promise<boolean>;
  createCurrentResumeVersion(version: ResumeVersion): Promise<void>;
}

export interface EntityIdProvider {
  create(scope:
    | 'candidate_profile'
    | 'private_file'
    | 'upload_ticket'
    | 'resume_version'
    | 'application'
    | 'application_answer'
    | 'status_event'
    | 'conversation'
    | 'message'
    | 'employer_note'
    | 'interview_proposal'
    | 'interview_option'
    | 'notification'
    | 'organization'
    | 'organization_member'
    | 'organization_branch'
    | 'job'
    | 'job_location'
    | 'job_question'
    | 'audit_log'
    | 'entitlement'
    | 'abuse_report'
    | 'abuse_report_action'
    | 'credential'
    | 'credential_review_action'
    | 'download_ticket'
    | 'file_access_event'
    | 'market_listing'
    | 'market_submission_action'
    | 'market_moderation_event'
    | 'market_conversation'
    | 'market_message'
    | 'market_message_report'
    | 'market_message_report_action'
    | 'market_listing_report'
    | 'market_listing_report_action'
  ): EntityId;
}

export interface EmployerWorkspaceRepository {
  countOwnedOrganizations(userId: EntityId): Promise<number>;
  readWorkspace(organizationId: EntityId, now: IsoDateTime): Promise<EmployerWorkspace | null>;
  findBranchOrganizationId(branchId: EntityId): Promise<EntityId | null>;
  createOrganization(input: {
    organizationId: EntityId;
    membershipId: EntityId;
    branchId: EntityId;
    ownerUserId: EntityId;
    body: CreateEmployerOrganizationBody;
    now: IsoDateTime;
  }): Promise<void>;
  updateOrganization(input: {
    organizationId: EntityId;
    body: UpdateEmployerOrganizationBody;
    now: IsoDateTime;
  }): Promise<boolean>;
  createBranch(input: {
    organizationId: EntityId;
    branchId: EntityId;
    body: CreateEmployerBranchBody;
    now: IsoDateTime;
  }): Promise<EmployerBranchView>;
  createJob(input: {
    organizationId: EntityId;
    jobId: EntityId;
    locationId: EntityId;
    creatorUserId: EntityId;
    body: CreateEmployerJobBody;
    status: 'draft' | 'published_pending_review';
    questionIds: EntityId[];
    now: IsoDateTime;
    expiresAt?: IsoDateTime;
  }): Promise<EmployerJobView>;
  transitionJob(input: {
    organizationId: EntityId;
    jobId: EntityId;
    expectedUpdatedAt: IsoDateTime;
    fromStatuses: Array<'draft' | 'published_pending_review' | 'active_verified' | 'paused'>;
    status: 'published_pending_review' | 'paused' | 'closed';
    now: IsoDateTime;
    expiresAt?: IsoDateTime;
  }): Promise<boolean>;
}

export interface AuditWriter {
  append(input: {
    actorUserId?: EntityId;
    action: string;
    entityType: string;
    entityId: EntityId;
    reason?: string;
    metadata?: Record<string, string | number | boolean | null>;
    occurredAt: IsoDateTime;
  }): Promise<void>;
}

export interface AdminOperationsRepository {
  readWorkspace(): Promise<AdminOperationsWorkspace>;
  moderateJob(input: {
    jobId: EntityId;
    actorUserId: EntityId;
    action: AdminJobAction;
    reason: string;
    expectedUpdatedAt: IsoDateTime;
    now: IsoDateTime;
    auditId: EntityId;
  }): Promise<boolean>;
  moderateOrganization(input: {
    organizationId: EntityId;
    actorUserId: EntityId;
    action: AdminOrganizationAction;
    reason: string;
    expectedUpdatedAt: IsoDateTime;
    now: IsoDateTime;
    auditId: EntityId;
  }): Promise<boolean>;
  grantEntitlement(input: {
    entitlementId: EntityId;
    organizationId: EntityId;
    actorUserId: EntityId;
    type: AdminEntitlementType;
    quantity: number;
    startsAt: IsoDateTime;
    endsAt?: IsoDateTime;
    reason: string;
    now: IsoDateTime;
    auditId: EntityId;
  }): Promise<AdminEntitlementView | null>;
  revokeEntitlement(input: {
    entitlementId: EntityId;
    organizationId: EntityId;
    actorUserId: EntityId;
    reason: string;
    now: IsoDateTime;
    auditId: EntityId;
  }): Promise<boolean>;
}

export type {
  AdminAuditLogView,
  AdminEntitlementView,
  AdminJobQueueItem,
  AdminOrganizationQueueItem,
};
