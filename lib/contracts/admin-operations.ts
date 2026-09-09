export type AdminJobAction = 'approve' | 'request_changes' | 'hide' | 'reject';
export type AdminOrganizationAction = 'approve' | 'request_changes' | 'suspend' | 'reject' | 'restore';
export type AdminEntitlementType = 'active_job_slot' | 'job_extension' | 'featured_job';

export interface AdminJobQueueItem {
  id: string;
  organizationId: string;
  title: string;
  organizationName: string;
  cityName: string;
  category: string;
  scheduleText: string;
  salaryText: string;
  status: 'published_pending_review';
  publishedAt?: string;
  expiresAt?: string;
  updatedAt: string;
}

export interface AdminOrganizationQueueItem {
  id: string;
  publicName: string;
  organizationType: string;
  verificationStatus: 'pending' | 'needs_correction';
  branchCount: number;
  pendingJobCount: number;
  updatedAt: string;
}

export interface AdminOrganizationOption {
  id: string;
  publicName: string;
  verificationStatus: 'pending' | 'verified' | 'needs_correction' | 'rejected' | 'suspended';
}

export interface AdminEntitlementView {
  id: string;
  organizationId: string;
  organizationName: string;
  type: AdminEntitlementType;
  quantity: number;
  startsAt: string;
  endsAt?: string;
  revokedAt?: string;
  createdAt: string;
}

export interface AdminAuditLogView {
  id: string;
  actorUserId: string;
  action: string;
  entityType: string;
  entityId: string;
  entityLabel: string;
  reason: string;
  occurredAt: string;
}

export interface AdminOperationsWorkspace {
  jobs: AdminJobQueueItem[];
  organizations: AdminOrganizationQueueItem[];
  entitlementOrganizations: AdminOrganizationOption[];
  entitlements: AdminEntitlementView[];
  audit: AdminAuditLogView[];
}

export interface ModerateAdminJobBody {
  action: AdminJobAction;
  reason: string;
  expectedUpdatedAt: string;
}

export interface ModerateAdminOrganizationBody {
  action: AdminOrganizationAction;
  reason: string;
  expectedUpdatedAt: string;
}

export interface GrantAdminEntitlementBody {
  type: AdminEntitlementType;
  quantity: number;
  startsAt?: string;
  endsAt?: string;
  reason: string;
}

export interface RevokeAdminEntitlementBody {
  reason: string;
}
