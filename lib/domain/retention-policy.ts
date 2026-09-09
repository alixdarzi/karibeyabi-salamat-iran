export const PRIVATE_DATA_RETENTION_POLICY = {
  version: 'draft-v1',
  approved: false,
  accountRecoveryDays: 30,
  unclaimedUploadTicketDays: 1,
  blockedOrFailedFileDays: 1,
  consumedTicketAuditDays: 30,
  privateFileAccessAuditDays: 730,
  closedMarketplaceConversationDays: 365,
  safeguards: [
    'Referenced resume versions, application answers, credentials, and marketplace files must never be deleted by age alone.',
    'Object deletion and database tombstoning must be idempotent and auditable.',
    'Legal hold and an open abuse report must pause deletion of linked records.',
  ],
} as const;

export type PrivateDataRetentionPolicy = typeof PRIVATE_DATA_RETENTION_POLICY;
