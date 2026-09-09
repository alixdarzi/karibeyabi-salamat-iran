import type { SessionPrincipalRecord, SessionPrincipalRepository } from '../contracts/providers.js';
import type { AccountRole, AccountStatus, StaffRole } from '../domain/model.js';

type IdentityRow = {
  session_id: string;
  user_id: string;
  token_hash: string;
  expires_at: string;
  revoked_at: string | null;
  mobile_e164: string;
  account_status: AccountStatus;
  account_roles_json: string;
  user_created_at: string;
  user_updated_at: string;
  deletion_requested_at: string | null;
};

type MembershipRow = {
  organization_id: string;
  member_role: 'owner' | 'recruiter';
  member_status: 'invited' | 'active' | 'revoked';
};

type StaffRow = { staff_role: StaffRole };

function parseRoles(value: string): AccountRole[] {
  const parsed = JSON.parse(value) as unknown;
  if (!Array.isArray(parsed) || parsed.some((role) => role !== 'candidate' && role !== 'employer')) {
    throw new Error('Malformed persisted account roles.');
  }
  return [...new Set(parsed)] as AccountRole[];
}

export class D1SessionPrincipalStore implements SessionPrincipalRepository {
  constructor(private readonly database: D1Database) {}

  async findBySessionTokenHash(tokenHash: string): Promise<SessionPrincipalRecord | null> {
    const identity = await this.database.prepare(
      `SELECT s.id AS session_id, s.user_id, s.token_hash, s.expires_at, s.revoked_at,
              u.mobile_e164, u.account_status, u.account_roles_json,
              u.created_at AS user_created_at, u.updated_at AS user_updated_at, u.deletion_requested_at
       FROM app_sessions s
       INNER JOIN app_users u ON u.id = s.user_id
       WHERE s.token_hash = ?
       LIMIT 1`,
    ).bind(tokenHash).first<IdentityRow>();
    if (!identity) return null;

    const [memberships, staff] = await Promise.all([
      this.database.prepare(
        `SELECT organization_id, member_role, member_status
         FROM app_organization_memberships
         WHERE user_id = ? AND member_status = 'active'
         ORDER BY organization_id`,
      ).bind(identity.user_id).all<MembershipRow>(),
      this.database.prepare(
        `SELECT staff_role FROM app_staff_assignments
         WHERE user_id = ? AND revoked_at IS NULL
         ORDER BY staff_role`,
      ).bind(identity.user_id).all<StaffRow>(),
    ]);

    return {
      session: {
        id: identity.session_id,
        userId: identity.user_id,
        tokenHash: identity.token_hash,
        expiresAt: identity.expires_at,
        ...(identity.revoked_at ? { revokedAt: identity.revoked_at } : {}),
      },
      user: {
        id: identity.user_id,
        mobileE164: identity.mobile_e164,
        status: identity.account_status,
        accountRoles: parseRoles(identity.account_roles_json),
        createdAt: identity.user_created_at,
        updatedAt: identity.user_updated_at,
        ...(identity.deletion_requested_at ? { deletionRequestedAt: identity.deletion_requested_at } : {}),
      },
      staffRoles: (staff.results ?? []).map((row) => row.staff_role),
      organizationMemberships: (memberships.results ?? []).map((row) => ({
        organizationId: row.organization_id,
        role: row.member_role,
        status: row.member_status,
      })),
    };
  }

  async revokeSession(sessionId: string, revokedAt: string): Promise<boolean> {
    const result = await this.database.prepare(
      `UPDATE app_sessions SET revoked_at = ? WHERE id = ? AND revoked_at IS NULL`,
    ).bind(revokedAt, sessionId).run();
    return Number(result.meta.changes ?? 0) === 1;
  }
}
