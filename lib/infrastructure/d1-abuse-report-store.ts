import { ABUSE_REPORT_SCHEMA_STATEMENTS } from '../../db/schema.js';
import type { AbuseReportRepository, ReportableJobTarget, ReportableMessageTarget } from '../application/abuse-report-service.js';
import type {
  AbuseReportActionView,
  AbuseReportDetail,
  AbuseReportQueueItem,
} from '../contracts/abuse-reports.js';
import { ensureApplicationPersistence } from './d1-application-store.js';

type JobTargetRow = {
  job_id: string;
  organization_id: string;
  organization_name: string;
  target_title: string;
};

type MessageTargetRow = JobTargetRow & {
  message_id: string;
  application_id: string;
  conversation_id: string;
  candidate_user_id: string;
  sender_user_id: string;
};

type ReportRow = {
  id: string;
  target_type: AbuseReportQueueItem['targetType'];
  target_title: string;
  organization_id: string;
  organization_name: string;
  job_id: string;
  application_id: string | null;
  message_id: string | null;
  reporter_user_id: string;
  reason_code: AbuseReportQueueItem['reasonCode'];
  details: string | null;
  priority: AbuseReportQueueItem['priority'];
  status: AbuseReportQueueItem['status'];
  created_at: string;
  updated_at: string;
};

type DetailRow = ReportRow & {
  exact_message_id: string | null;
  exact_message_sender_role: 'candidate' | 'employer' | null;
  exact_message_body: string | null;
  exact_message_created_at: string | null;
};

type ActionRow = {
  id: string;
  actor_user_id: string;
  action: AbuseReportActionView['action'];
  reason: string;
  occurred_at: string;
};

const readyDatabases = new WeakSet<object>();

export async function ensureAbuseReportPersistence(database: D1Database): Promise<void> {
  const key = database as unknown as object;
  if (readyDatabases.has(key)) return;
  await ensureApplicationPersistence(database);
  await database.batch(ABUSE_REPORT_SCHEMA_STATEMENTS.map((statement) => database.prepare(statement)));
  readyDatabases.add(key);
}

function mapReport(row: ReportRow): AbuseReportQueueItem {
  return {
    id: row.id,
    targetType: row.target_type,
    targetTitle: row.target_title,
    organizationId: row.organization_id,
    organizationName: row.organization_name,
    jobId: row.job_id,
    ...(row.application_id ? { applicationId: row.application_id } : {}),
    ...(row.message_id ? { messageId: row.message_id } : {}),
    reporterUserId: row.reporter_user_id,
    reasonCode: row.reason_code,
    ...(row.details ? { details: row.details } : {}),
    priority: row.priority,
    status: row.status,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

const reportSelect = `
  SELECT r.id, r.target_type,
         CASE WHEN r.target_type = 'message' THEN 'پیام در گفت‌وگوی ' || j.title ELSE j.title END AS target_title,
         r.organization_id, o.public_name AS organization_name, r.job_id,
         r.application_id, r.message_id, r.reporter_user_id, r.reason_code,
         r.details, r.priority, r.status, r.created_at, r.updated_at
  FROM abuse_reports r
  JOIN public_jobs j ON j.id = r.job_id
  JOIN public_organizations o ON o.id = r.organization_id`;

export class D1AbuseReportStore implements AbuseReportRepository {
  constructor(private readonly database: D1Database) {}

  async findJobTarget(jobId: string): Promise<ReportableJobTarget | null> {
    const row = await this.database.prepare(
      `SELECT j.id AS job_id, j.organization_id, o.public_name AS organization_name, j.title AS target_title
       FROM public_jobs j
       JOIN public_organizations o ON o.id = j.organization_id
       WHERE j.id = ? AND j.status IN ('published_pending_review', 'active_verified')`,
    ).bind(jobId).first<JobTargetRow>();
    return row ? {
      jobId: row.job_id,
      organizationId: row.organization_id,
      organizationName: row.organization_name,
      targetTitle: row.target_title,
    } : null;
  }

  async findMessageTarget(messageId: string): Promise<ReportableMessageTarget | null> {
    const row = await this.database.prepare(
      `SELECT m.id AS message_id, m.sender_user_id, c.id AS conversation_id,
              c.application_id, c.candidate_user_id, j.id AS job_id, j.organization_id,
              o.public_name AS organization_name, j.title AS target_title
       FROM application_messages m
       JOIN application_conversations c ON c.id = m.conversation_id
       JOIN applications a ON a.id = c.application_id
       JOIN public_jobs j ON j.id = a.job_id AND j.organization_id = c.organization_id
       JOIN public_organizations o ON o.id = j.organization_id
       WHERE m.id = ?`,
    ).bind(messageId).first<MessageTargetRow>();
    return row ? {
      messageId: row.message_id,
      senderUserId: row.sender_user_id,
      conversationId: row.conversation_id,
      applicationId: row.application_id,
      candidateUserId: row.candidate_user_id,
      jobId: row.job_id,
      organizationId: row.organization_id,
      organizationName: row.organization_name,
      targetTitle: row.target_title,
    } : null;
  }

  async create(input: Parameters<AbuseReportRepository['create']>[0]): Promise<boolean> {
    const result = await this.database.prepare(
      `INSERT OR IGNORE INTO abuse_reports
        (id, reporter_user_id, target_type, target_id, job_id, organization_id,
         application_id, conversation_id, message_id, reason_code, details,
         priority, status, created_at, updated_at, resolved_at, resolution_action_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'open', ?, ?, NULL, NULL)`,
    ).bind(
      input.id,
      input.reporterUserId,
      input.targetType,
      input.targetId,
      input.jobId,
      input.organizationId,
      input.applicationId ?? null,
      input.conversationId ?? null,
      input.messageId ?? null,
      input.reasonCode,
      input.details ?? null,
      input.priority,
      input.now,
      input.now,
    ).run();
    return result.meta.changes === 1;
  }

  async listOpen(): Promise<AbuseReportQueueItem[]> {
    const result = await this.database.prepare(
      `${reportSelect}
       WHERE r.status = 'open'
       ORDER BY CASE r.priority WHEN 'urgent' THEN 0 WHEN 'high' THEN 1 ELSE 2 END,
                r.created_at, r.id
       LIMIT 100`,
    ).all<ReportRow>();
    return (result.results ?? []).map(mapReport);
  }

  async readDetail(reportId: string): Promise<AbuseReportDetail | null> {
    const [row, actionResult] = await Promise.all([
      this.database.prepare(
        `SELECT base.*,
                m.id AS exact_message_id, m.sender_role AS exact_message_sender_role,
                m.body AS exact_message_body, m.created_at AS exact_message_created_at
         FROM (${reportSelect} WHERE r.id = ?) base
         LEFT JOIN application_messages m
           ON base.status = 'open' AND base.message_id = m.id`,
      ).bind(reportId).first<DetailRow>(),
      this.database.prepare(
        `SELECT id, actor_user_id, action, reason, occurred_at
         FROM abuse_report_actions
         WHERE report_id = ?
         ORDER BY occurred_at DESC, id DESC
         LIMIT 100`,
      ).bind(reportId).all<ActionRow>(),
    ]);
    if (!row) return null;
    const detail: AbuseReportDetail = {
      ...mapReport(row),
      actions: (actionResult.results ?? []).map((action) => ({
        id: action.id,
        actorUserId: action.actor_user_id,
        action: action.action,
        reason: action.reason,
        occurredAt: action.occurred_at,
      })),
    };
    if (
      row.status === 'open'
      && row.exact_message_id
      && row.exact_message_sender_role
      && row.exact_message_body
      && row.exact_message_created_at
    ) {
      detail.exactMessage = {
        id: row.exact_message_id,
        senderRole: row.exact_message_sender_role,
        body: row.exact_message_body,
        createdAt: row.exact_message_created_at,
      };
    }
    return detail;
  }

  async appendMessageAccess(input: Parameters<AbuseReportRepository['appendMessageAccess']>[0]): Promise<boolean> {
    const result = await this.database.prepare(
      `INSERT INTO abuse_report_actions (id, report_id, actor_user_id, action, reason, occurred_at)
       SELECT ?, id, ?, 'view_message', ?, ?
       FROM abuse_reports
       WHERE id = ? AND status = 'open' AND message_id IS NOT NULL`,
    ).bind(input.actionId, input.actorUserId, input.reason, input.now, input.reportId).run();
    return result.meta.changes === 1;
  }

  async resolve(input: Parameters<AbuseReportRepository['resolve']>[0]): Promise<boolean> {
    const statements: D1PreparedStatement[] = [
      this.database.prepare(
        `UPDATE abuse_reports
         SET status = 'closed', resolved_at = ?, updated_at = ?, resolution_action_id = ?
         WHERE id = ? AND status = 'open' AND updated_at = ?`,
      ).bind(input.now, input.now, input.actionId, input.reportId, input.expectedUpdatedAt),
    ];
    if (input.action === 'hide_job') {
      statements.push(this.database.prepare(
        `UPDATE public_jobs SET status = 'removed', updated_at = ?
         WHERE id = (SELECT job_id FROM abuse_reports WHERE id = ?)
           AND EXISTS (
             SELECT 1 FROM abuse_reports
             WHERE id = ? AND status = 'closed' AND resolution_action_id = ?
           )`,
      ).bind(input.now, input.reportId, input.reportId, input.actionId));
    }
    if (input.action === 'suspend_organization') {
      statements.push(this.database.prepare(
        `UPDATE public_organizations SET verification_status = 'suspended', updated_at = ?
         WHERE id = (SELECT organization_id FROM abuse_reports WHERE id = ?)
           AND EXISTS (
             SELECT 1 FROM abuse_reports
             WHERE id = ? AND status = 'closed' AND resolution_action_id = ?
           )`,
      ).bind(input.now, input.reportId, input.reportId, input.actionId));
    }
    statements.push(this.database.prepare(
      `INSERT INTO abuse_report_actions (id, report_id, actor_user_id, action, reason, occurred_at)
       SELECT ?, id, ?, ?, ?, ? FROM abuse_reports
       WHERE id = ? AND status = 'closed' AND resolution_action_id = ?`,
    ).bind(
      input.actionId,
      input.actorUserId,
      input.action,
      input.reason,
      input.now,
      input.reportId,
      input.actionId,
    ));
    const results = await this.database.batch(statements);
    return results[0]?.meta.changes === 1 && results.at(-1)?.meta.changes === 1;
  }
}
