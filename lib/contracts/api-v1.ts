import type {
  CandidateProfile,
  CompensationTerms,
  EmploymentType,
  JobQuestion,
  PrivateFile,
  ResumeVersion,
  ShiftType,
} from '../domain/model.js';
import type {
  AddEmployerNoteBody,
  ApplicationEngagementView,
  CreateInterviewProposalBody,
  InAppNotification,
  MarkNotificationsReadBody,
  RespondToInterviewProposalBody,
  SendApplicationMessageBody,
} from './application-engagement.js';

export type HttpMethod = 'GET' | 'POST' | 'PATCH' | 'DELETE';
export type ApiAudience = 'public' | 'signed_in' | 'candidate' | 'employer' | 'staff';

export interface ApiEndpointSpec {
  method: HttpMethod;
  path: string;
  audience: ApiAudience;
  purpose: string;
}

export const API_V1_ENDPOINTS: readonly ApiEndpointSpec[] = [
  { method: 'POST', path: '/api/v1/auth/otp/challenges', audience: 'public', purpose: 'Request a rate-limited login OTP' },
  { method: 'POST', path: '/api/v1/auth/otp/verifications', audience: 'public', purpose: 'Verify OTP and create an HttpOnly session' },
  { method: 'DELETE', path: '/api/v1/auth/session', audience: 'signed_in', purpose: 'Revoke the current session' },
  { method: 'GET', path: '/api/v1/me', audience: 'signed_in', purpose: 'Read account and available roles' },
  { method: 'PATCH', path: '/api/v1/me', audience: 'signed_in', purpose: 'Update account preferences or request deletion' },
  { method: 'GET', path: '/api/v1/me/candidate-profile', audience: 'candidate', purpose: 'Read candidate structured profile' },
  { method: 'PATCH', path: '/api/v1/me/candidate-profile', audience: 'candidate', purpose: 'Update candidate structured profile' },
  { method: 'POST', path: '/api/v1/me/resumes', audience: 'candidate', purpose: 'Create a resume version after a clean upload' },
  { method: 'POST', path: '/api/v1/private-files/upload-tickets', audience: 'signed_in', purpose: 'Create a short-lived private upload URL' },
  { method: 'POST', path: '/api/v1/private-files/download-tickets', audience: 'signed_in', purpose: 'Create a one-use five-minute download ticket after resource-scoped authorization' },
  { method: 'GET', path: '/api/v1/private-files/:fileId/download', audience: 'signed_in', purpose: 'Consume an owned download ticket and record completed file access' },
  { method: 'GET', path: '/api/v1/me/credentials', audience: 'candidate', purpose: 'List owned professional credentials without exposing evidence URLs' },
  { method: 'POST', path: '/api/v1/me/credentials', audience: 'candidate', purpose: 'Submit an owned clean professional credential for review' },
  { method: 'PATCH', path: '/api/v1/me/credentials/:credentialId', audience: 'candidate', purpose: 'Resubmit a correction-requested credential with optimistic concurrency' },
  { method: 'GET', path: '/api/v1/public/listing-counts', audience: 'public', purpose: 'Read active listing totals by city for the aggregate map' },
  { method: 'GET', path: '/api/v1/public/map-configuration', audience: 'public', purpose: 'Read a secret-free map layer configuration with a safe preview fallback' },
  { method: 'GET', path: '/api/v1/public/map-tiles/:z/:x/:y', audience: 'public', purpose: 'Proxy allowlisted Iran map tiles without exposing the provider credential' },
  { method: 'GET', path: '/api/v1/market/listings', audience: 'public', purpose: 'Read publicly visible health marketplace listings from durable storage' },
  { method: 'GET', path: '/api/v1/me/market-listings', audience: 'signed_in', purpose: 'Read owned equipment and healthcare-space listings with review outcomes' },
  { method: 'POST', path: '/api/v1/me/market-listings', audience: 'signed_in', purpose: 'Create a pending equipment or healthcare-space listing with owned clean files' },
  { method: 'PATCH', path: '/api/v1/me/market-listings/:listingId', audience: 'signed_in', purpose: 'Resubmit a correction-requested owned market listing with optimistic concurrency' },
  { method: 'GET', path: '/api/v1/me/market-conversations', audience: 'signed_in', purpose: 'List marketplace conversations owned by the current participant without exposing private contact data' },
  { method: 'GET', path: '/api/v1/me/market-conversations/:conversationId', audience: 'signed_in', purpose: 'Read and mark an owned marketplace conversation as seen' },
  { method: 'POST', path: '/api/v1/me/market-conversations/:conversationId/messages', audience: 'signed_in', purpose: 'Send a rate-limited message while the linked listing remains contactable' },
  { method: 'POST', path: '/api/v1/market/listings/:listingId/conversations', audience: 'signed_in', purpose: 'Start or reuse one private conversation with the owner of a real visible marketplace listing' },
  { method: 'POST', path: '/api/v1/market/messages/:messageId/reports', audience: 'signed_in', purpose: 'Report one exact message received inside an owned marketplace conversation' },
  { method: 'GET', path: '/api/v1/jobs', audience: 'public', purpose: 'Search durable public jobs with Persian normalization and privacy-safe location data' },
  { method: 'GET', path: '/api/v1/jobs/:jobId', audience: 'public', purpose: 'Read a durable public job' },
  { method: 'GET', path: '/api/v1/jobs/:jobId/application-form', audience: 'candidate', purpose: 'Read the custom application questions for an eligible job' },
  { method: 'POST', path: '/api/v1/jobs/:jobId/applications', audience: 'candidate', purpose: 'Create one application with immutable snapshots' },
  { method: 'GET', path: '/api/v1/me/applications', audience: 'candidate', purpose: 'List candidate applications and status history' },
  { method: 'PATCH', path: '/api/v1/me/applications/:applicationId', audience: 'candidate', purpose: 'Withdraw or confirm a hiring outcome' },
  { method: 'POST', path: '/api/v1/organizations', audience: 'employer', purpose: 'Create an employer organization' },
  { method: 'PATCH', path: '/api/v1/organizations/:organizationId', audience: 'employer', purpose: 'Update an authorized employer organization' },
  { method: 'GET', path: '/api/v1/organizations/:organizationId/workspace', audience: 'employer', purpose: 'Read private branches, jobs, and quota for an authorized organization' },
  { method: 'POST', path: '/api/v1/organizations/:organizationId/branches', audience: 'employer', purpose: 'Create an authorized organization branch' },
  { method: 'POST', path: '/api/v1/organizations/:organizationId/members', audience: 'employer', purpose: 'Invite an owner or recruiter' },
  { method: 'POST', path: '/api/v1/organizations/:organizationId/jobs', audience: 'employer', purpose: 'Create a draft job' },
  { method: 'PATCH', path: '/api/v1/organizations/:organizationId/jobs/:jobId', audience: 'employer', purpose: 'Edit, publish, pause, or close a job' },
  { method: 'GET', path: '/api/v1/organizations/:organizationId/jobs/:jobId/applications', audience: 'employer', purpose: 'List applicants for an owned job' },
  { method: 'PATCH', path: '/api/v1/organizations/:organizationId/applications/:applicationId', audience: 'employer', purpose: 'Move an applicant through allowed stages' },
  { method: 'GET', path: '/api/v1/applications/:applicationId/engagement', audience: 'signed_in', purpose: 'Read an authorized application conversation and interview state' },
  { method: 'POST', path: '/api/v1/applications/:applicationId/interview-proposals', audience: 'employer', purpose: 'Propose interview times' },
  { method: 'PATCH', path: '/api/v1/applications/:applicationId/interview-proposals/:proposalId', audience: 'candidate', purpose: 'Select or decline proposed interview times' },
  { method: 'POST', path: '/api/v1/applications/:applicationId/messages', audience: 'signed_in', purpose: 'Send a message inside an application conversation' },
  { method: 'POST', path: '/api/v1/applications/:applicationId/notes', audience: 'employer', purpose: 'Add a private employer note to an application' },
  { method: 'POST', path: '/api/v1/reports', audience: 'signed_in', purpose: 'Create one durable report for a visible job or an authorized conversation message' },
  { method: 'GET', path: '/api/v1/notifications', audience: 'signed_in', purpose: 'List in-app notifications' },
  { method: 'PATCH', path: '/api/v1/notifications', audience: 'signed_in', purpose: 'Mark owned in-app notifications as read' },
  { method: 'GET', path: '/api/v1/admin/workspace', audience: 'staff', purpose: 'Read capability-filtered moderation queues, entitlements, and audit history' },
  { method: 'GET', path: '/api/v1/admin/pilot-readiness', audience: 'staff', purpose: 'Read admin-only pilot blockers without exposing provider credentials' },
  { method: 'GET', path: '/api/v1/admin/reports', audience: 'staff', purpose: 'Read the abuse-report queue without message contents' },
  { method: 'GET', path: '/api/v1/admin/credentials', audience: 'staff', purpose: 'Read the pending credential queue without file URLs or full license numbers' },
  { method: 'POST', path: '/api/v1/admin/credentials/:credentialId/actions', audience: 'staff', purpose: 'Review a credential with capability, reason, version, and durable action history' },
  { method: 'GET', path: '/api/v1/admin/market-listings', audience: 'staff', purpose: 'Read capability-protected equipment and healthcare-space moderation queues' },
  { method: 'POST', path: '/api/v1/admin/market-listings/:listingId/actions', audience: 'staff', purpose: 'Moderate a market listing with reason, optimistic version, and durable action history' },
  { method: 'GET', path: '/api/v1/admin/market-message-reports', audience: 'staff', purpose: 'Read marketplace message reports without message bodies' },
  { method: 'GET', path: '/api/v1/admin/market-message-reports/:reportId', audience: 'staff', purpose: 'Read only the exact marketplace message linked to one open report and record support access' },
  { method: 'POST', path: '/api/v1/admin/market-message-reports/:reportId/actions', audience: 'staff', purpose: 'Close a marketplace message report with a durable reason and action history' },
  { method: 'GET', path: '/api/v1/admin/reports/:reportId', audience: 'staff', purpose: 'Read one report and only its exact linked message while the report is open' },
  { method: 'POST', path: '/api/v1/admin/reports/:reportId/actions', audience: 'staff', purpose: 'Close a report, hide its linked job, or suspend its organization with a durable reason' },
  { method: 'POST', path: '/api/v1/admin/jobs/:jobId/moderation', audience: 'staff', purpose: 'Moderate a job with an optimistic version and audit reason' },
  { method: 'POST', path: '/api/v1/admin/organizations/:organizationId/moderation', audience: 'staff', purpose: 'Moderate an organization with an optimistic version and audit reason' },
  { method: 'POST', path: '/api/v1/admin/organizations/:organizationId/entitlements', audience: 'staff', purpose: 'Grant an organization entitlement as an administrator' },
  { method: 'DELETE', path: '/api/v1/admin/organizations/:organizationId/entitlements/:entitlementId', audience: 'staff', purpose: 'Revoke an organization entitlement with an audit reason' },
] as const;

export interface ApiSuccess<T> {
  data: T;
  meta?: { requestId: string; nextCursor?: string };
}

export interface ApiError {
  error: {
    code:
      | 'validation_error'
      | 'unauthorized'
      | 'forbidden'
      | 'not_found'
      | 'conflict'
      | 'rate_limited'
      | 'file_rejected'
      | 'provider_unavailable';
    message: string;
    requestId: string;
    fieldErrors?: Record<string, string[]>;
    retryAfterSeconds?: number;
  };
}

export interface RequestOtpBody {
  mobile: string;
}

export interface VerifyOtpBody {
  challengeId: string;
  code: string;
}

export interface CreateUploadTicketBody {
  purpose: 'resume' | 'professional_credential' | 'identity_evidence' | 'candidate_photo' | 'application_answer' | 'message_attachment' | 'market_listing_image' | 'market_listing_document';
  filename: string;
  contentType: string;
  sizeBytes: number;
  sha256: string;
}

export interface CreateResumeVersionBody {
  fileId: string;
}

export interface ApplicationFormResponse {
  jobId: string;
  questions: JobQuestion[];
}

export interface CreateApplicationBody {
  resumeVersionId: string;
  answers: Array<{ questionId: string; value: string | number | boolean | string[]; fileId?: string }>;
}

export interface CandidateProfileBundle {
  profile: CandidateProfile | null;
  currentResume: {
    version: ResumeVersion;
    scanStatus: PrivateFile['scanStatus'];
  } | null;
  applicationReady: boolean;
}

export interface UpdateCandidateProfileBody {
  displayName?: string;
  occupationId: string;
  preferredCityIds?: string[];
  preferredEmploymentTypes?: EmploymentType[];
  preferredShifts?: ShiftType[];
  expectedCompensation?: CompensationTerms | null;
  availableFrom?: string | null;
}

export interface UpdateEmployerApplicationBody {
  status: 'viewed' | 'under_review' | 'interview_proposed' | 'interview_scheduled' | 'selected' | 'rejected';
  reason?: string;
}

export interface UpdateCandidateApplicationBody {
  action: 'withdraw' | 'confirm_hire' | 'decline_hire';
  reason?: string;
}

export type {
  AddEmployerNoteBody,
  ApplicationEngagementView,
  CreateInterviewProposalBody,
  InAppNotification,
  MarkNotificationsReadBody,
  RespondToInterviewProposalBody,
  SendApplicationMessageBody,
};
export type {
  CreateEmployerBranchBody,
  CreateEmployerJobBody,
  CreateEmployerOrganizationBody,
  EmployerWorkspace,
  UpdateEmployerJobBody,
  UpdateEmployerOrganizationBody,
} from './employer-workspace.js';
