import type { AccountRole, EntityId, StaffRole } from './model.js';

export type Portal = 'candidate' | 'employer' | 'staff';
export type StaffCapability =
  | 'review_jobs'
  | 'review_organizations'
  | 'review_credentials'
  | 'review_marketplace'
  | 'resolve_abuse_reports'
  | 'manage_taxonomy'
  | 'grant_entitlements'
  | 'manage_staff';

export interface PrincipalOrganizationMembership {
  organizationId: EntityId;
  role: 'owner' | 'recruiter';
  status: 'invited' | 'active' | 'revoked';
}

export interface AuthenticatedPrincipal {
  userId: EntityId;
  accountStatus: 'active' | 'suspended' | 'deletion_pending' | 'anonymized';
  accountRoles: AccountRole[];
  staffRoles: StaffRole[];
  organizationMemberships: PrincipalOrganizationMembership[];
}

const capabilityRoles: Record<StaffCapability, ReadonlySet<StaffRole>> = {
  review_jobs: new Set(['admin', 'moderator']),
  review_organizations: new Set(['admin', 'moderator']),
  review_credentials: new Set(['admin', 'moderator']),
  review_marketplace: new Set(['admin', 'moderator']),
  resolve_abuse_reports: new Set(['admin', 'moderator', 'support']),
  manage_taxonomy: new Set(['admin']),
  grant_entitlements: new Set(['admin']),
  manage_staff: new Set(['admin']),
};

export function canEnterPortal(principal: AuthenticatedPrincipal, portal: Portal): boolean {
  if (principal.accountStatus !== 'active') return false;
  if (portal === 'staff') return principal.staffRoles.length > 0;
  return principal.accountRoles.includes(portal);
}

export function hasStaffCapability(
  principal: AuthenticatedPrincipal,
  capability: StaffCapability,
): boolean {
  if (!canEnterPortal(principal, 'staff')) return false;
  return principal.staffRoles.some((role) => capabilityRoles[capability].has(role));
}

export function canManageOrganization(input: {
  principal: AuthenticatedPrincipal;
  organizationId: EntityId;
  action: 'edit_profile' | 'manage_jobs' | 'review_applicants' | 'invite_members';
}): boolean {
  if (!canEnterPortal(input.principal, 'employer')) return false;
  const membership = input.principal.organizationMemberships.find(
    (item) => item.organizationId === input.organizationId && item.status === 'active',
  );
  if (!membership) return false;
  if (input.action === 'invite_members') return membership.role === 'owner';
  return membership.role === 'owner' || membership.role === 'recruiter';
}
