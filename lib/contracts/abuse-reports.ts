export type AbuseReportTargetType = 'job' | 'message';
export type AbuseReportReasonCode =
  | 'misleading_information'
  | 'privacy_violation'
  | 'harassment'
  | 'payment_request'
  | 'unrelated_documents'
  | 'impersonation'
  | 'other';
export type AbuseReportPriority = 'normal' | 'high' | 'urgent';
export type AbuseReportStatus = 'open' | 'closed';
export type AbuseReportResolutionAction = 'close' | 'hide_job' | 'suspend_organization';

export interface CreateAbuseReportBody {
  targetType: AbuseReportTargetType;
  targetId: string;
  reasonCode: AbuseReportReasonCode;
  details?: string;
}

export interface AbuseReportReceipt {
  id: string;
  status: 'open';
  createdAt: string;
}

export interface AbuseReportQueueItem {
  id: string;
  targetType: AbuseReportTargetType;
  targetTitle: string;
  organizationId: string;
  organizationName: string;
  jobId: string;
  applicationId?: string;
  messageId?: string;
  reporterUserId: string;
  reasonCode: AbuseReportReasonCode;
  details?: string;
  priority: AbuseReportPriority;
  status: AbuseReportStatus;
  createdAt: string;
  updatedAt: string;
}

export interface AbuseReportActionView {
  id: string;
  actorUserId: string;
  action: AbuseReportResolutionAction | 'view_message';
  reason: string;
  occurredAt: string;
}

export interface AbuseReportExactMessage {
  id: string;
  senderRole: 'candidate' | 'employer';
  body: string;
  createdAt: string;
}

export interface AbuseReportDetail extends AbuseReportQueueItem {
  exactMessage?: AbuseReportExactMessage;
  actions: AbuseReportActionView[];
}

export interface AbuseReportWorkspace {
  reports: AbuseReportQueueItem[];
}

export interface ResolveAbuseReportBody {
  action: AbuseReportResolutionAction;
  reason: string;
  expectedUpdatedAt: string;
}
