export type RetentionPreviewGroupId =
  | 'unclaimed_private_files'
  | 'blocked_or_failed_private_files'
  | 'expired_upload_tickets'
  | 'consumed_upload_ticket_audit'
  | 'account_recovery_complete'
  | 'referenced_private_files';

export interface RetentionPreviewGroup {
  id: RetentionPreviewGroupId;
  label: string;
  count: number;
  cutoffAt?: string;
  disposition: 'review' | 'preserve';
  detail: string;
}

export interface RetentionPreviewView {
  generatedAt: string;
  policyVersion: string;
  policyStatus: 'draft' | 'approved';
  mode: 'dry_run_only';
  deletionEnabled: false;
  containsPersonalData: false;
  legalHoldRegistryReady: false;
  summary: {
    fileReviewCandidates: number;
    protectedReferencedFiles: number;
    expiredTicketRecords: number;
    accountsPastRecoveryWindow: number;
    openReportHolds: number;
  };
  groups: RetentionPreviewGroup[];
  safeguards: string[];
}
