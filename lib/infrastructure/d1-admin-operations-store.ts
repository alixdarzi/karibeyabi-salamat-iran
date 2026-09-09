import { ADMIN_OPERATIONS_SCHEMA_STATEMENTS } from '../../db/schema.js';
import type { AdminOperationsRepository } from '../contracts/providers.js';
import type {
  AdminAuditLogView,
  AdminEntitlementView,
  AdminJobQueueItem,
  AdminOperationsWorkspace,
  AdminOrganizationQueueItem,
  AdminOrganizationOption,
} from '../contracts/admin-operations.js';
import { ensureEmployerWorkspacePersistence } from './d1-employer-workspace-store.js';

type JobQueueRow = {
  id: string;
  organization_id: string;
  title: string;
  organization_name: string;
  city_name: string;
  category: string;
  schedule_text: string;
  salary_text: string;
  status: 'published_pending_review';
  published_at: string | null;
  expires_at: string | null;
  updated_at: string;
};

type OrganizationQueueRow = {
  id: string;
  public_name: string;
  organization_type: string;
  verification_status: 'pending' | 'needs_correction';
  branch_count: number;
  pending_job_count: number;
  updated_at: string;
};

type EntitlementRow = {
  id: string;
  organization_id: string;
  organization_name: string;
  entitlement_type: AdminEntitlementView['type'];
  quantity: number;
  starts_at: string;
  ends_at: string | null;
  revoked_at: string | null;
  created_at: string;
};

type AuditRow = {
  id: string;
  actor_user_id: string;
  action: string;
  entity_type: string;
  entity_id: string;
  entity_label: string;
  reason: string;
  occurred_at: string;
};

type OrganizationOptionRow = {
  id: string;
  public_name: string;
  verification_status: AdminOrganizationOption['verificationStatus'];
};

const readyDatabases = new WeakSet<object>();

export async function ensureAdminOperationsPersistence(database: D1Database): Promise<void> {
  const key = database as unknown as object;
  if (readyDatabases.has(key)) return;
  await ensureEmployerWorkspacePersistence(database);
  await database.batch(ADMIN_OPERATIONS_SCHEMA_STATEMENTS.map((statement) => database.prepare(statement)));
  readyDatabases.add(key);
}

function mapJob(row: JobQueueRow): AdminJobQueueItem {
  return {
    id: row.id,
    organizationId: row.organization_id,
    title: row.title,
    organizationName: row.organization_name,
    cityName: row.city_name,
    category: row.category,
    scheduleText: row.schedule_text,
    salaryText: row.salary_text,
    status: row.status,
    ...(row.published_at ? { publishedAt: row.published_at } : {}),
    ...(row.expires_at ? { expiresAt: row.expires_at } : {}),
    updatedAt: row.updated_at,
  };
}

function mapOrganization(row: OrganizationQueueRow): AdminOrganizationQueueItem {
  return {
    id: row.id,
    publicName: row.public_name,
    organizationType: row.organization_type,
    verificationStatus: row.verification_status,
    branchCount: Number(row.branch_count),
    pendingJobCount: Number(row.pending_job_count),
    updatedAt: row.updated_at,
  };
}

function mapEntitlement(row: EntitlementRow): AdminEntitlementView {
  return {
    id: row.id,
    organizationId: row.organization_id,
    organizationName: row.organization_name,
    type: row.entitlement_type,
    quantity: Number(row.quantity),
    startsAt: row.starts_at,
    ...(row.ends_at ? { endsAt: row.ends_at } : {}),
    ...(row.revoked_at ? { revokedAt: row.revoked_at } : {}),
    createdAt: row.created_at,
  };
}

function mapAudit(row: AuditRow): AdminAuditLogView {
  return {
    id: row.id,
    actorUserId: row.actor_user_id,
    action: row.action,
    entityType: row.entity_type,
    entityId: row.entity_id,
    entityLabel: row.entity_label,
    reason: row.reason,
    occurredAt: row.occurred_at,
  };
}

const jobTransitions = {
  approve: { status: 'active_verified', moderation: 'approved', label: 'تأیید آگهی' },
  request_changes: { status: 'draft', moderation: 'needs_changes', label: 'درخواست اصلاح آگهی' },
  hide: { status: 'removed', moderation: 'hidden', label: 'مخفی‌کردن آگهی' },
  reject: { status: 'removed', moderation: 'rejected', label: 'رد آگهی' },
} as const;

const organizationTransitions = {
  approve: { status: 'verified', label: 'تأیید مرکز', from: ['pending', 'needs_correction'] },
  request_changes: { status: 'needs_correction', label: 'درخواست اصلاح مرکز', from: ['pending'] },
  suspend: { status: 'suspended', label: 'تعلیق مرکز', from: ['pending', 'needs_correction', 'verified'] },
  reject: { status: 'rejected', label: 'رد مرکز', from: ['pending', 'needs_correction'] },
  restore: { status: 'verified', label: 'بازگردانی مرکز', from: ['suspended'] },
} as const;

export class D1AdminOperationsStore implements AdminOperationsRepository {
  constructor(private readonly database: D1Database) {}

  async readWorkspace(): Promise<AdminOperationsWorkspace> {
    const [jobs, organizations, entitlementOrganizations, entitlements, audit] = await Promise.all([
      this.database.prepare(
        `SELECT j.id, j.organization_id, j.title, o.public_name AS organization_name,
                l.city_name, j.category, j.schedule_text, j.salary_text, j.status,
                j.published_at, j.expires_at, j.updated_at
         FROM public_jobs j
         JOIN public_organizations o ON o.id = j.organization_id
         JOIN public_job_locations l ON l.id = j.location_id
         WHERE j.status = 'published_pending_review'
         ORDER BY COALESCE(j.published_at, j.created_at) ASC, j.id
         LIMIT 100`,
      ).all<JobQueueRow>(),
      this.database.prepare(
        `SELECT o.id, o.public_name, COALESCE(p.organization_type, 'other') AS organization_type,
                o.verification_status,
                COUNT(DISTINCT b.id) AS branch_count,
                COUNT(DISTINCT CASE WHEN j.status = 'published_pending_review' THEN j.id END) AS pending_job_count,
                o.updated_at
         FROM public_organizations o
         LEFT JOIN public_organization_profiles p ON p.organization_id = o.id
         LEFT JOIN public_organization_branches b ON b.organization_id = o.id AND b.status = 'active'
         LEFT JOIN public_jobs j ON j.organization_id = o.id
         WHERE o.verification_status IN ('pending', 'needs_correction')
         GROUP BY o.id, o.public_name, p.organization_type, o.verification_status, o.updated_at
         ORDER BY o.updated_at ASC, o.id
         LIMIT 100`,
      ).all<OrganizationQueueRow>(),
      this.database.prepare(
        `SELECT id, public_name, verification_status
         FROM public_organizations
         WHERE verification_status <> 'rejected'
         ORDER BY public_name, id
         LIMIT 500`,
      ).all<OrganizationOptionRow>(),
      this.database.prepare(
        `SELECT e.id, e.organization_id, o.public_name AS organization_name,
                e.entitlement_type, e.quantity, e.starts_at, e.ends_at,
                r.revoked_at, e.created_at
         FROM organization_entitlements e
         JOIN public_organizations o ON o.id = e.organization_id
         LEFT JOIN organization_entitlement_revocations r ON r.entitlement_id = e.id
         ORDER BY e.created_at DESC, e.id DESC
         LIMIT 200`,
      ).all<EntitlementRow>(),
      this.database.prepare(
        `SELECT id, actor_user_id, action, entity_type, entity_id, entity_label, reason, occurred_at
         FROM admin_audit_logs
         ORDER BY occurred_at DESC, id DESC
         LIMIT 100`,
      ).all<AuditRow>(),
    ]);
    return {
      jobs: (jobs.results ?? []).map(mapJob),
      organizations: (organizations.results ?? []).map(mapOrganization),
      entitlementOrganizations: (entitlementOrganizations.results ?? []).map((row) => ({
        id: row.id,
        publicName: row.public_name,
        verificationStatus: row.verification_status,
      })),
      entitlements: (entitlements.results ?? []).map(mapEntitlement),
      audit: (audit.results ?? []).map(mapAudit),
    };
  }

  async moderateJob(input: Parameters<AdminOperationsRepository['moderateJob']>[0]): Promise<boolean> {
    const transition = jobTransitions[input.action];
    const allowed = input.action === 'hide'
      ? ['published_pending_review', 'active_verified']
      : ['published_pending_review'];
    const placeholders = allowed.map(() => '?').join(', ');
    const results = await this.database.batch([
      this.database.prepare(
        `UPDATE public_jobs
         SET status = ?, published_at = CASE WHEN ? = 'active_verified' THEN COALESCE(published_at, ?) ELSE published_at END,
             updated_at = ?
         WHERE id = ? AND updated_at = ? AND status IN (${placeholders})`,
      ).bind(transition.status, transition.status, input.now, input.now, input.jobId, input.expectedUpdatedAt, ...allowed),
      this.database.prepare(
        `INSERT INTO admin_job_moderation
          (job_id, moderation_status, reason, moderated_by_staff_user_id, moderated_at)
         SELECT id, ?, ?, ?, ? FROM public_jobs
         WHERE id = ? AND status = ? AND updated_at = ?
         ON CONFLICT(job_id) DO UPDATE SET
           moderation_status = excluded.moderation_status,
           reason = excluded.reason,
           moderated_by_staff_user_id = excluded.moderated_by_staff_user_id,
           moderated_at = excluded.moderated_at`,
      ).bind(transition.moderation, input.reason, input.actorUserId, input.now, input.jobId, transition.status, input.now),
      this.database.prepare(
        `INSERT INTO admin_audit_logs
          (id, actor_user_id, action, entity_type, entity_id, entity_label, reason, metadata_json, occurred_at)
         SELECT ?, ?, ?, 'job', id, title, ?, ?, ? FROM public_jobs
         WHERE id = ? AND status = ? AND updated_at = ?`,
      ).bind(
        input.auditId, input.actorUserId, transition.label, input.reason,
        JSON.stringify({ moderationStatus: transition.moderation, jobStatus: transition.status }), input.now,
        input.jobId, transition.status, input.now,
      ),
    ]);
    return results.every((result) => Number(result.meta.changes ?? 0) === 1);
  }

  async moderateOrganization(input: Parameters<AdminOperationsRepository['moderateOrganization']>[0]): Promise<boolean> {
    const transition = organizationTransitions[input.action];
    const placeholders = transition.from.map(() => '?').join(', ');
    const results = await this.database.batch([
      this.database.prepare(
        `UPDATE public_organizations SET verification_status = ?, updated_at = ?
         WHERE id = ? AND updated_at = ? AND verification_status IN (${placeholders})`,
      ).bind(transition.status, input.now, input.organizationId, input.expectedUpdatedAt, ...transition.from),
      this.database.prepare(
        `INSERT INTO admin_audit_logs
          (id, actor_user_id, action, entity_type, entity_id, entity_label, reason, metadata_json, occurred_at)
         SELECT ?, ?, ?, 'organization', id, public_name, ?, ?, ? FROM public_organizations
         WHERE id = ? AND verification_status = ? AND updated_at = ?`,
      ).bind(
        input.auditId, input.actorUserId, transition.label, input.reason,
        JSON.stringify({ verificationStatus: transition.status }), input.now,
        input.organizationId, transition.status, input.now,
      ),
    ]);
    return results.every((result) => Number(result.meta.changes ?? 0) === 1);
  }

  async grantEntitlement(input: Parameters<AdminOperationsRepository['grantEntitlement']>[0]): Promise<AdminEntitlementView | null> {
    const results = await this.database.batch([
      this.database.prepare(
        `INSERT INTO organization_entitlements
          (id, organization_id, entitlement_type, quantity, starts_at, ends_at,
           granted_by_staff_user_id, created_at)
         SELECT ?, id, ?, ?, ?, ?, ?, ? FROM public_organizations WHERE id = ?`,
      ).bind(
        input.entitlementId, input.type, input.quantity, input.startsAt, input.endsAt ?? null,
        input.actorUserId, input.now, input.organizationId,
      ),
      this.database.prepare(
        `INSERT INTO admin_audit_logs
          (id, actor_user_id, action, entity_type, entity_id, entity_label, reason, metadata_json, occurred_at)
         SELECT ?, ?, 'اعطای سهمیه', 'entitlement', ?, public_name, ?, ?, ?
         FROM public_organizations WHERE id = ?`,
      ).bind(
        input.auditId, input.actorUserId, input.entitlementId, input.reason,
        JSON.stringify({ organizationId: input.organizationId, type: input.type, quantity: input.quantity }),
        input.now, input.organizationId,
      ),
    ]);
    if (!results.every((result) => Number(result.meta.changes ?? 0) === 1)) return null;
    const row = await this.database.prepare(
      `SELECT e.id, e.organization_id, o.public_name AS organization_name,
              e.entitlement_type, e.quantity, e.starts_at, e.ends_at,
              r.revoked_at, e.created_at
       FROM organization_entitlements e
       JOIN public_organizations o ON o.id = e.organization_id
       LEFT JOIN organization_entitlement_revocations r ON r.entitlement_id = e.id
       WHERE e.id = ? AND e.organization_id = ?`,
    ).bind(input.entitlementId, input.organizationId).first<EntitlementRow>();
    return row ? mapEntitlement(row) : null;
  }

  async revokeEntitlement(input: Parameters<AdminOperationsRepository['revokeEntitlement']>[0]): Promise<boolean> {
    const results = await this.database.batch([
      this.database.prepare(
        `INSERT INTO organization_entitlement_revocations
          (entitlement_id, revoked_by_staff_user_id, reason, revoked_at)
         SELECT e.id, ?, ?, ? FROM organization_entitlements e
         WHERE e.id = ? AND e.organization_id = ?
           AND NOT EXISTS (
             SELECT 1 FROM organization_entitlement_revocations r WHERE r.entitlement_id = e.id
           )`,
      ).bind(input.actorUserId, input.reason, input.now, input.entitlementId, input.organizationId),
      this.database.prepare(
        `INSERT INTO admin_audit_logs
          (id, actor_user_id, action, entity_type, entity_id, entity_label, reason, metadata_json, occurred_at)
         SELECT ?, ?, 'لغو سهمیه', 'entitlement', e.id, o.public_name, ?, ?, ?
         FROM organization_entitlements e
         JOIN public_organizations o ON o.id = e.organization_id
         JOIN organization_entitlement_revocations r ON r.entitlement_id = e.id
         WHERE e.id = ? AND e.organization_id = ? AND r.revoked_at = ?`,
      ).bind(
        input.auditId, input.actorUserId, input.reason,
        JSON.stringify({ organizationId: input.organizationId }), input.now,
        input.entitlementId, input.organizationId, input.now,
      ),
    ]);
    return results.every((result) => Number(result.meta.changes ?? 0) === 1);
  }
}
