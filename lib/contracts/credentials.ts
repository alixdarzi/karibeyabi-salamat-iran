import type { CredentialType, ReviewStatus } from '../domain/model.js';

export type ReviewableCredentialType = Exclude<CredentialType, 'identity_evidence'>;
export type AdminCredentialAction = 'approve' | 'request_changes' | 'reject';
export type PrivateDownloadResourceType = 'owned_resume' | 'application_resume' | 'credential_evidence' | 'market_listing_file';

export interface CandidateCredentialView {
  id: string;
  type: ReviewableCredentialType;
  label: string;
  licenseNumber?: string;
  expiresOn?: string;
  evidenceFilename: string;
  evidenceContentType: string;
  scanStatus: 'pending' | 'clean' | 'blocked' | 'failed';
  reviewStatus: ReviewStatus;
  reviewReason?: string;
  submittedAt: string;
  updatedAt: string;
}

export interface AdminCredentialQueueItem {
  id: string;
  candidateLabel: string;
  type: ReviewableCredentialType;
  label: string;
  maskedLicenseNumber?: string;
  expiresOn?: string;
  evidenceFilename: string;
  evidenceContentType: string;
  scanStatus: 'clean';
  reviewStatus: 'pending';
  submittedAt: string;
  updatedAt: string;
}

export interface CandidateCredentialWorkspace {
  credentials: CandidateCredentialView[];
}

export interface AdminCredentialWorkspace {
  credentials: AdminCredentialQueueItem[];
}

export interface CreateCandidateCredentialBody {
  type: ReviewableCredentialType;
  label: string;
  licenseNumber?: string;
  expiresOn?: string;
  evidenceFileId: string;
}

export interface ResubmitCandidateCredentialBody extends CreateCandidateCredentialBody {
  expectedUpdatedAt: string;
}

export interface ReviewAdminCredentialBody {
  action: AdminCredentialAction;
  reason: string;
  expectedUpdatedAt: string;
}

export interface CreatePrivateDownloadTicketBody {
  resourceType: PrivateDownloadResourceType;
  resourceId: string;
}

export interface PrivateDownloadTicketView {
  fileId: string;
  downloadUrl: string;
  expiresAt: string;
  filename: string;
  contentType: string;
}
