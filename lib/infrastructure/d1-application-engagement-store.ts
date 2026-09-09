import type {
  ApplicationEngagementTarget,
  ApplicationEngagementView,
  EmployerApplicationNote,
  EngagementMessage,
  InAppNotification,
  InterviewOptionView,
  InterviewProposalView,
} from '../contracts/application-engagement.js';
import type {
  ApplicationEngagementRepository,
  PersistedNotification,
} from '../application/application-engagement-service.js';
import { OperationalError } from '../application/errors.js';

type TargetRow = {
  application_id: string;
  candidate_user_id: string;
  organization_id: string;
  application_status: ApplicationEngagementTarget['applicationStatus'];
  application_updated_at: string;
};

type MessageRow = {
  id: string;
  sender_user_id: string;
  sender_role: EngagementMessage['senderRole'];
  body: string;
  created_at: string;
  read_at: string | null;
};

type NoteRow = {
  id: string;
  author_user_id: string;
  body: string;
  created_at: string;
};

type ProposalRow = {
  id: string;
  proposed_by_user_id: string;
  method: InterviewProposalView['method'];
  location_label: string | null;
  selected_option_id: string | null;
  status: InterviewProposalView['status'];
  created_at: string;
  responded_at: string | null;
};

type OptionRow = {
  id: string;
  proposal_id: string;
  starts_at: string;
  ends_at: string;
};

type NotificationRow = {
  id: string;
  notification_type: InAppNotification['type'];
  title: string;
  body: string;
  entity_type: 'application';
  entity_id: string;
  read_at: string | null;
  created_at: string;
};

function optional<T>(value: T | null): T | undefined {
  return value === null ? undefined : value;
}

function mapMessage(row: MessageRow): EngagementMessage {
  return {
    id: row.id,
    senderUserId: row.sender_user_id,
    senderRole: row.sender_role,
    body: row.body,
    createdAt: row.created_at,
    readAt: optional(row.read_at),
  };
}

function mapNote(row: NoteRow): EmployerApplicationNote {
  return {
    id: row.id,
    authorUserId: row.author_user_id,
    body: row.body,
    createdAt: row.created_at,
  };
}

function mapNotification(row: NotificationRow): InAppNotification {
  return {
    id: row.id,
    type: row.notification_type,
    title: row.title,
    body: row.body,
    entityType: row.entity_type,
    entityId: row.entity_id,
    readAt: optional(row.read_at),
    createdAt: row.created_at,
  };
}

export class D1ApplicationEngagementStore implements ApplicationEngagementRepository {
  constructor(private readonly database: D1Database) {}

  async findTargetById(applicationId: string): Promise<ApplicationEngagementTarget | null> {
    const row = await this.database.prepare(
      `SELECT a.id AS application_id, a.candidate_user_id, j.organization_id,
              a.status AS application_status, a.updated_at AS application_updated_at
       FROM applications a
       JOIN public_jobs j ON j.id = a.job_id
       WHERE a.id = ?`,
    ).bind(applicationId).first<TargetRow>();
    return row ? {
      applicationId: row.application_id,
      candidateUserId: row.candidate_user_id,
      organizationId: row.organization_id,
      applicationStatus: row.application_status,
      applicationUpdatedAt: row.application_updated_at,
    } : null;
  }

  async readEngagement(input: {
    applicationId: string;
    includeEmployerNotes: boolean;
  }): Promise<ApplicationEngagementView> {
    const [messageResult, proposalResult, optionResult, noteResult] = await Promise.all([
      this.database.prepare(
        `SELECT m.id, m.sender_user_id, m.sender_role, m.body, m.created_at, m.read_at
         FROM application_messages m
         JOIN application_conversations c ON c.id = m.conversation_id
         WHERE c.application_id = ?
         ORDER BY m.created_at, m.id
         LIMIT 250`,
      ).bind(input.applicationId).all<MessageRow>(),
      this.database.prepare(
        `SELECT id, proposed_by_user_id, method, location_label, selected_option_id, status, created_at, responded_at
         FROM interview_proposals
         WHERE application_id = ?
         ORDER BY created_at DESC, id
         LIMIT 20`,
      ).bind(input.applicationId).all<ProposalRow>(),
      this.database.prepare(
        `SELECT io.id, io.proposal_id, io.starts_at, io.ends_at
         FROM interview_options io
         JOIN interview_proposals ip ON ip.id = io.proposal_id
         WHERE ip.application_id = ?
         ORDER BY io.starts_at, io.id`,
      ).bind(input.applicationId).all<OptionRow>(),
      input.includeEmployerNotes
        ? this.database.prepare(
          `SELECT id, author_user_id, body, created_at
           FROM application_employer_notes
           WHERE application_id = ?
           ORDER BY created_at DESC, id
           LIMIT 100`,
        ).bind(input.applicationId).all<NoteRow>()
        : Promise.resolve({ results: [] as NoteRow[] }),
    ]);
    const optionsByProposal = new Map<string, InterviewOptionView[]>();
    for (const row of optionResult.results ?? []) {
      const current = optionsByProposal.get(row.proposal_id) ?? [];
      current.push({ id: row.id, startsAt: row.starts_at, endsAt: row.ends_at });
      optionsByProposal.set(row.proposal_id, current);
    }
    const view: ApplicationEngagementView = {
      applicationId: input.applicationId,
      messages: (messageResult.results ?? []).map(mapMessage),
      interviewProposals: (proposalResult.results ?? []).map((row) => ({
        id: row.id,
        proposedByUserId: row.proposed_by_user_id,
        method: row.method,
        locationLabel: optional(row.location_label),
        options: optionsByProposal.get(row.id) ?? [],
        selectedOptionId: optional(row.selected_option_id),
        status: row.status,
        createdAt: row.created_at,
        respondedAt: optional(row.responded_at),
      })),
    };
    if (input.includeEmployerNotes) view.employerNotes = (noteResult.results ?? []).map(mapNote);
    return view;
  }

  async markMessagesRead(input: {
    applicationId: string;
    readerRole: EngagementMessage['senderRole'];
    readAt: string;
  }): Promise<void> {
    await this.database.prepare(
      `UPDATE application_messages
       SET read_at = ?
       WHERE read_at IS NULL
         AND sender_role <> ?
         AND conversation_id IN (
           SELECT id FROM application_conversations WHERE application_id = ?
         )`,
    ).bind(input.readAt, input.readerRole, input.applicationId).run();
  }

  async countRecentMessagesBySender(input: {
    applicationId: string;
    senderUserId: string;
    since: string;
  }): Promise<number> {
    const row = await this.database.prepare(
      `SELECT COUNT(*) AS count
       FROM application_messages m
       JOIN application_conversations c ON c.id = m.conversation_id
       WHERE c.application_id = ? AND m.sender_user_id = ? AND m.created_at >= ?`,
    ).bind(input.applicationId, input.senderUserId, input.since).first<{ count: number }>();
    return Number(row?.count ?? 0);
  }

  async listOrganizationNotificationRecipients(organizationId: string): Promise<string[]> {
    const result = await this.database.prepare(
      `SELECT user_id FROM app_organization_memberships
       WHERE organization_id = ? AND member_status = 'active'
       ORDER BY user_id`,
    ).bind(organizationId).all<{ user_id: string }>();
    return (result.results ?? []).map((row) => row.user_id);
  }

  async addMessage(input: {
    conversationId: string;
    applicationId: string;
    organizationId: string;
    candidateUserId: string;
    message: EngagementMessage;
    notifications: PersistedNotification[];
  }): Promise<void> {
    const statements = [
      this.database.prepare(
        `INSERT OR IGNORE INTO application_conversations
          (id, application_id, organization_id, candidate_user_id, created_at)
         SELECT ?, ?, ?, ?, ?
         WHERE EXISTS (
           SELECT 1 FROM applications a
           JOIN public_jobs j ON j.id = a.job_id
           WHERE a.id = ? AND a.candidate_user_id = ? AND j.organization_id = ?
         )`,
      ).bind(
        input.conversationId,
        input.applicationId,
        input.organizationId,
        input.candidateUserId,
        input.message.createdAt,
        input.applicationId,
        input.candidateUserId,
        input.organizationId,
      ),
      this.database.prepare(
        `INSERT INTO application_messages
          (id, conversation_id, sender_user_id, sender_role, body, created_at, read_at)
         SELECT ?, id, ?, ?, ?, ?, NULL
         FROM application_conversations
         WHERE application_id = ?`,
      ).bind(
        input.message.id,
        input.message.senderUserId,
        input.message.senderRole,
        input.message.body,
        input.message.createdAt,
        input.applicationId,
      ),
      ...input.notifications.map((item) => this.notificationInsert(item, { kind: 'message', id: input.message.id })),
    ];
    const results = await this.database.batch(statements);
    if (results[1]?.meta.changes !== 1) {
      throw new OperationalError('conflict', 'گفت‌وگو هم‌زمان تغییر کرد؛ دوباره تلاش کنید.');
    }
  }

  async addEmployerNote(input: {
    applicationId: string;
    organizationId: string;
    note: EmployerApplicationNote;
  }): Promise<void> {
    const result = await this.database.prepare(
      `INSERT INTO application_employer_notes
        (id, application_id, organization_id, author_user_id, body, created_at)
       SELECT ?, ?, ?, ?, ?, ?
       WHERE EXISTS (
         SELECT 1 FROM applications a
         JOIN public_jobs j ON j.id = a.job_id
         WHERE a.id = ? AND j.organization_id = ?
       )`,
    ).bind(
      input.note.id,
      input.applicationId,
      input.organizationId,
      input.note.authorUserId,
      input.note.body,
      input.note.createdAt,
      input.applicationId,
      input.organizationId,
    ).run();
    if (result.meta.changes !== 1) throw new OperationalError('not_found', 'درخواست برای این مرکز پیدا نشد.');
  }

  async createInterviewProposal(input: Parameters<ApplicationEngagementRepository['createInterviewProposal']>[0]): Promise<void> {
    const updateApplication = this.database.prepare(
      `UPDATE applications
       SET status = ?, hiring_confirmation = 'not_applicable', updated_at = ?
       WHERE id = ? AND status = ? AND updated_at = ?`,
    ).bind(
      input.nextStatus,
      input.proposal.createdAt,
      input.target.applicationId,
      input.target.applicationStatus,
      input.target.applicationUpdatedAt,
    );
    const insertStatusEvent = this.statusEventInsert(input.statusEvent, input.proposal.createdAt);
    const insertProposal = this.database.prepare(
      `INSERT INTO interview_proposals
        (id, application_id, proposed_by_user_id, method, location_label, selected_option_id, status, created_at, responded_at)
       SELECT ?, ?, ?, ?, ?, NULL, 'proposed', ?, NULL
       WHERE EXISTS (
         SELECT 1 FROM applications WHERE id = ? AND status = ? AND updated_at = ?
       )`,
    ).bind(
      input.proposal.id,
      input.target.applicationId,
      input.proposal.proposedByUserId,
      input.proposal.method,
      input.proposal.locationLabel ?? null,
      input.proposal.createdAt,
      input.target.applicationId,
      input.nextStatus,
      input.proposal.createdAt,
    );
    const optionStatements = input.proposal.options.map((option) => this.database.prepare(
      `INSERT INTO interview_options (id, proposal_id, starts_at, ends_at)
       SELECT ?, ?, ?, ? WHERE EXISTS (
         SELECT 1 FROM interview_proposals WHERE id = ? AND status = 'proposed'
       )`,
    ).bind(option.id, input.proposal.id, option.startsAt, option.endsAt, input.proposal.id));
    const results = await this.database.batch([
      updateApplication,
      insertStatusEvent,
      insertProposal,
      ...optionStatements,
      this.notificationInsert(input.notification, { kind: 'proposal', id: input.proposal.id, status: 'proposed' }),
    ]);
    if (results.some((result) => result.meta.changes !== 1)) {
      throw new OperationalError('conflict', 'درخواست هم‌زمان تغییر کرده است؛ وضعیت تازه را دوباره دریافت کنید.');
    }
  }

  async respondToInterviewProposal(input: Parameters<ApplicationEngagementRepository['respondToInterviewProposal']>[0]): Promise<void> {
    const selectedOptionGuard = input.proposalStatus === 'scheduled'
      ? `AND EXISTS (
           SELECT 1 FROM interview_options io
           WHERE io.proposal_id = p.id AND io.id = ?
         )`
      : '';
    const updateApplication = this.database.prepare(
      `UPDATE applications
       SET status = ?, hiring_confirmation = 'not_applicable', updated_at = ?
       WHERE id = ? AND status = ? AND updated_at = ?
         AND EXISTS (
           SELECT 1 FROM interview_proposals p
           WHERE p.id = ? AND p.application_id = applications.id AND p.status = 'proposed'
           ${selectedOptionGuard}
         )`,
    ).bind(
      input.nextStatus,
      input.respondedAt,
      input.target.applicationId,
      input.target.applicationStatus,
      input.target.applicationUpdatedAt,
      input.proposalId,
      ...(input.proposalStatus === 'scheduled' ? [input.optionId ?? ''] : []),
    );
    const insertStatusEvent = this.statusEventInsert(input.statusEvent, input.respondedAt);
    const updateProposal = this.database.prepare(
      `UPDATE interview_proposals
       SET status = ?, selected_option_id = ?, responded_at = ?
       WHERE id = ? AND application_id = ? AND status = 'proposed'
         AND EXISTS (
           SELECT 1 FROM applications
           WHERE id = ? AND status = ? AND updated_at = ?
         )`,
    ).bind(
      input.proposalStatus,
      input.optionId ?? null,
      input.respondedAt,
      input.proposalId,
      input.target.applicationId,
      input.target.applicationId,
      input.nextStatus,
      input.respondedAt,
    );
    const results = await this.database.batch([
      updateApplication,
      insertStatusEvent,
      updateProposal,
      this.notificationInsert(input.notification, {
        kind: 'proposal',
        id: input.proposalId,
        status: input.proposalStatus,
        respondedAt: input.respondedAt,
      }),
    ]);
    if (results.some((result) => result.meta.changes !== 1)) {
      throw new OperationalError('conflict', 'پیشنهاد مصاحبه هم‌زمان تغییر کرده است؛ دوباره دریافت کنید.');
    }
  }

  async listNotifications(userId: string): Promise<InAppNotification[]> {
    const result = await this.database.prepare(
      `SELECT id, notification_type, title, body, entity_type, entity_id, read_at, created_at
       FROM notifications
       WHERE user_id = ?
       ORDER BY created_at DESC, id
       LIMIT 100`,
    ).bind(userId).all<NotificationRow>();
    return (result.results ?? []).map(mapNotification);
  }

  async markNotificationsRead(input: {
    userId: string;
    notificationIds: string[];
    readAt: string;
  }): Promise<number> {
    const placeholders = input.notificationIds.map(() => '?').join(', ');
    const result = await this.database.prepare(
      `UPDATE notifications SET read_at = ?
       WHERE user_id = ? AND read_at IS NULL AND id IN (${placeholders})`,
    ).bind(input.readAt, input.userId, ...input.notificationIds).run();
    return result.meta.changes;
  }

  private statusEventInsert(event: Parameters<ApplicationEngagementRepository['createInterviewProposal']>[0]['statusEvent'], expectedUpdatedAt: string): D1PreparedStatement {
    return this.database.prepare(
      `INSERT INTO application_status_events
        (id, application_id, from_status, to_status, actor_user_id, actor_role, reason, created_at)
       SELECT ?, ?, ?, ?, ?, ?, ?, ?
       WHERE EXISTS (
         SELECT 1 FROM applications WHERE id = ? AND status = ? AND updated_at = ?
       )`,
    ).bind(
      event.id,
      event.applicationId,
      event.fromStatus ?? null,
      event.toStatus,
      event.actorUserId,
      event.actorRole,
      event.reason ?? null,
      event.createdAt,
      event.applicationId,
      event.toStatus,
      expectedUpdatedAt,
    );
  }

  private notificationInsert(
    item: PersistedNotification,
    guard?: { kind: 'message'; id: string } | {
      kind: 'proposal';
      id: string;
      status: InterviewProposalView['status'];
      respondedAt?: string;
    },
  ): D1PreparedStatement {
    if (guard?.kind === 'message') {
      return this.database.prepare(
        `INSERT INTO notifications
          (id, user_id, notification_type, title, body, entity_type, entity_id, read_at, created_at)
         SELECT ?, ?, ?, ?, ?, 'application', ?, NULL, ?
         WHERE EXISTS (SELECT 1 FROM application_messages WHERE id = ?)`,
      ).bind(
        item.id, item.userId, item.type, item.title, item.body, item.entityId, item.createdAt, guard.id,
      );
    }
    if (guard?.kind === 'proposal') {
      const respondedGuard = guard.respondedAt ? ' AND responded_at = ?' : '';
      return this.database.prepare(
        `INSERT INTO notifications
          (id, user_id, notification_type, title, body, entity_type, entity_id, read_at, created_at)
         SELECT ?, ?, ?, ?, ?, 'application', ?, NULL, ?
         WHERE EXISTS (
           SELECT 1 FROM interview_proposals WHERE id = ? AND status = ?${respondedGuard}
         )`,
      ).bind(
        item.id,
        item.userId,
        item.type,
        item.title,
        item.body,
        item.entityId,
        item.createdAt,
        guard.id,
        guard.status,
        ...(guard.respondedAt ? [guard.respondedAt] : []),
      );
    }
    return this.database.prepare(
      `INSERT INTO notifications
        (id, user_id, notification_type, title, body, entity_type, entity_id, read_at, created_at)
       VALUES (?, ?, ?, ?, ?, 'application', ?, NULL, ?)`,
    ).bind(item.id, item.userId, item.type, item.title, item.body, item.entityId, item.createdAt);
  }
}
