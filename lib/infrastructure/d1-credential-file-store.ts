import { PRIVATE_DOWNLOAD_AND_CREDENTIAL_SCHEMA_STATEMENTS } from '../../db/schema.js';
import type { CredentialRecord, CredentialRepository } from '../application/credential-service.js';
import type {
  PrivateDownloadRepository,
  PrivateDownloadTarget,
  PrivateDownloadTicketRecord,
} from '../application/private-download-service.js';
import type {
  AdminCredentialQueueItem,
  CandidateCredentialView,
  PrivateDownloadResourceType,
} from '../contracts/credentials.js';
import type { PrivateFile } from '../domain/model.js';
import { ensureApplicationPersistence } from './d1-application-store.js';
import { ensureMarketPersistence } from './d1-market-store.js';

type PrivateFileRow = {
  file_id: string;
  owner_user_id: string;
  purpose: PrivateFile['purpose'];
  object_key: string;
  original_filename: string;
  content_type: string;
  size_bytes: number;
  sha256: string;
  scan_status: PrivateFile['scanStatus'];
  created_at: string;
  deleted_at: string | null;
};

type CredentialRow = PrivateFileRow & {
  id: string;
  candidate_profile_id: string;
  candidate_user_id: string;
  candidate_label: string | null;
  credential_type: CandidateCredentialView['type'];
  label: string;
  license_number: string | null;
  expires_on: string | null;
  evidence_file_id: string;
  review_status: CandidateCredentialView['reviewStatus'];
  review_reason: string | null;
  submitted_at: string;
  updated_at: string;
};

type DownloadTargetRow = PrivateFileRow & {
  resource_id: string;
  resource_type: PrivateDownloadResourceType;
  candidate_user_id: string;
  organization_id: string | null;
  credential_review_status: PrivateDownloadTarget['credentialReviewStatus'] | null;
  market_listing_status: PrivateDownloadTarget['marketListingStatus'] | null;
};

type DownloadTicketRow = {
  id: string;
  file_id: string;
  viewer_user_id: string;
  token_hash: string;
  resource_type: PrivateDownloadResourceType;
  resource_id: string;
  created_at: string;
  expires_at: string;
  consumed_at: string | null;
};

const readyDatabases = new WeakSet<object>();

export async function ensureCredentialFilePersistence(database: D1Database): Promise<void> {
  const key = database as unknown as object;
  if (readyDatabases.has(key)) return;
  await ensureApplicationPersistence(database);
  await ensureMarketPersistence(database);
  await database.batch(PRIVATE_DOWNLOAD_AND_CREDENTIAL_SCHEMA_STATEMENTS.map((statement) => database.prepare(statement)));
  readyDatabases.add(key);
}

function mapFile(row: PrivateFileRow): PrivateFile {
  return {
    id: row.file_id,
    ownerUserId: row.owner_user_id,
    purpose: row.purpose,
    objectKey: row.object_key,
    originalFilename: row.original_filename,
    contentType: row.content_type,
    sizeBytes: Number(row.size_bytes),
    sha256: row.sha256,
    scanStatus: row.scan_status,
    createdAt: row.created_at,
    ...(row.deleted_at ? { deletedAt: row.deleted_at } : {}),
  };
}

function mapCandidateCredential(row: CredentialRow): CandidateCredentialView {
  return {
    id: row.id,
    type: row.credential_type,
    label: row.label,
    ...(row.license_number ? { licenseNumber: row.license_number } : {}),
    ...(row.expires_on ? { expiresOn: row.expires_on } : {}),
    evidenceFilename: row.original_filename,
    evidenceContentType: row.content_type,
    scanStatus: row.scan_status,
    reviewStatus: row.review_status,
    ...(row.review_reason ? { reviewReason: row.review_reason } : {}),
    submittedAt: row.submitted_at,
    updatedAt: row.updated_at,
  };
}

function maskLicenseNumber(value: string | null): string | undefined {
  if (!value) return undefined;
  const compact = value.replace(/\s+/g, '');
  return compact.length <= 3 ? '•••' : `••••${compact.slice(-3)}`;
}

const credentialSelect = `
  SELECT c.id, c.candidate_profile_id, p.user_id AS candidate_user_id,
         p.display_name AS candidate_label, c.credential_type, c.label,
         c.license_number, c.expires_on, c.evidence_file_id, c.review_status,
         c.review_reason, c.submitted_at, c.updated_at,
         f.id AS file_id, f.owner_user_id, f.purpose, f.object_key,
         f.original_filename, f.content_type, f.size_bytes, f.sha256,
         f.scan_status, f.created_at, f.deleted_at
  FROM candidate_credentials c
  JOIN candidate_profiles p ON p.id = c.candidate_profile_id
  JOIN private_files f ON f.id = c.evidence_file_id`;

export class D1CredentialFileStore implements CredentialRepository, PrivateDownloadRepository {
  constructor(private readonly database: D1Database) {}

  async findCandidateProfile(userId: string): Promise<{ id: string; displayName?: string } | null> {
    const row = await this.database.prepare(
      `SELECT id, display_name FROM candidate_profiles WHERE user_id = ?`,
    ).bind(userId).first<{ id: string; display_name: string | null }>();
    return row ? { id: row.id, ...(row.display_name ? { displayName: row.display_name } : {}) } : null;
  }

  async findPrivateFile(fileId: string): Promise<PrivateFile | null> {
    const row = await this.database.prepare(
      `SELECT id AS file_id, owner_user_id, purpose, object_key, original_filename,
              content_type, size_bytes, sha256, scan_status, created_at, deleted_at
       FROM private_files WHERE id = ?`,
    ).bind(fileId).first<PrivateFileRow>();
    return row ? mapFile(row) : null;
  }

  async listForCandidate(userId: string): Promise<CandidateCredentialView[]> {
    const result = await this.database.prepare(
      `${credentialSelect}
       WHERE p.user_id = ?
       ORDER BY c.submitted_at DESC, c.id DESC
       LIMIT 50`,
    ).bind(userId).all<CredentialRow>();
    return (result.results ?? []).map(mapCandidateCredential);
  }

  async findCredential(credentialId: string): Promise<CredentialRecord | null> {
    const row = await this.database.prepare(
      `${credentialSelect} WHERE c.id = ?`,
    ).bind(credentialId).first<CredentialRow>();
    if (!row) return null;
    return {
      ...mapCandidateCredential(row),
      candidateProfileId: row.candidate_profile_id,
      candidateUserId: row.candidate_user_id,
      candidateLabel: row.candidate_label ?? 'کارجوی بدون نام',
      evidenceFileId: row.evidence_file_id,
    };
  }

  async createCredential(input: Parameters<CredentialRepository['createCredential']>[0]): Promise<boolean> {
    const result = await this.database.prepare(
      `INSERT OR IGNORE INTO candidate_credentials
        (id, candidate_profile_id, credential_type, label, license_number, expires_on,
         evidence_file_id, review_status, submitted_at, updated_at,
         reviewed_by_staff_user_id, reviewed_at, review_reason, last_review_action_id)
       SELECT ?, p.id, ?, ?, ?, ?, f.id, 'pending', ?, ?, NULL, NULL, NULL, NULL
       FROM candidate_profiles p
       JOIN private_files f ON f.id = ? AND f.owner_user_id = p.user_id
       WHERE p.id = ? AND f.purpose = 'professional_credential'
         AND f.scan_status = 'clean' AND f.deleted_at IS NULL`,
    ).bind(
      input.id,
      input.type,
      input.label,
      input.licenseNumber ?? null,
      input.expiresOn ?? null,
      input.now,
      input.now,
      input.evidenceFileId,
      input.candidateProfileId,
    ).run();
    return result.meta.changes === 1;
  }

  async resubmitCredential(input: Parameters<CredentialRepository['resubmitCredential']>[0]): Promise<boolean> {
    const result = await this.database.prepare(
      `UPDATE candidate_credentials
       SET credential_type = ?, label = ?, license_number = ?, expires_on = ?, evidence_file_id = ?,
           review_status = 'pending', submitted_at = ?, updated_at = ?, reviewed_by_staff_user_id = NULL,
           reviewed_at = NULL, review_reason = NULL, last_review_action_id = NULL
       WHERE id = ? AND updated_at = ? AND review_status IN ('needs_correction', 'rejected')
         AND candidate_profile_id = (SELECT id FROM candidate_profiles WHERE user_id = ?)
         AND EXISTS (
           SELECT 1 FROM private_files f
           WHERE f.id = ? AND f.owner_user_id = ? AND f.purpose = 'professional_credential'
             AND f.scan_status = 'clean' AND f.deleted_at IS NULL
         )
         AND NOT EXISTS (
           SELECT 1 FROM candidate_credentials other
           WHERE other.evidence_file_id = ? AND other.id <> ?
         )`,
    ).bind(
      input.type,
      input.label,
      input.licenseNumber ?? null,
      input.expiresOn ?? null,
      input.evidenceFileId,
      input.now,
      input.now,
      input.credentialId,
      input.expectedUpdatedAt,
      input.candidateUserId,
      input.evidenceFileId,
      input.candidateUserId,
      input.evidenceFileId,
      input.credentialId,
    ).run();
    return result.meta.changes === 1;
  }

  async listPending(): Promise<AdminCredentialQueueItem[]> {
    const result = await this.database.prepare(
      `${credentialSelect}
       WHERE c.review_status = 'pending' AND f.scan_status = 'clean' AND f.deleted_at IS NULL
       ORDER BY c.submitted_at ASC, c.id
       LIMIT 100`,
    ).all<CredentialRow>();
    return (result.results ?? []).map((row) => ({
      id: row.id,
      candidateLabel: row.candidate_label ?? 'کارجوی بدون نام',
      type: row.credential_type,
      label: row.label,
      ...(maskLicenseNumber(row.license_number) ? { maskedLicenseNumber: maskLicenseNumber(row.license_number) } : {}),
      ...(row.expires_on ? { expiresOn: row.expires_on } : {}),
      evidenceFilename: row.original_filename,
      evidenceContentType: row.content_type,
      scanStatus: 'clean',
      reviewStatus: 'pending',
      submittedAt: row.submitted_at,
      updatedAt: row.updated_at,
    }));
  }

  async reviewCredential(input: Parameters<CredentialRepository['reviewCredential']>[0]): Promise<boolean> {
    const nextStatus = input.action === 'approve'
      ? 'verified'
      : input.action === 'request_changes'
        ? 'needs_correction'
        : 'rejected';
    const results = await this.database.batch([
      this.database.prepare(
        `UPDATE candidate_credentials
         SET review_status = ?, reviewed_by_staff_user_id = ?, reviewed_at = ?,
             review_reason = ?, last_review_action_id = ?, updated_at = ?
         WHERE id = ? AND review_status = 'pending' AND updated_at = ?`,
      ).bind(
        nextStatus,
        input.actorUserId,
        input.now,
        input.reason,
        input.actionId,
        input.now,
        input.credentialId,
        input.expectedUpdatedAt,
      ),
      this.database.prepare(
        `INSERT INTO credential_review_actions
          (id, credential_id, actor_user_id, action, reason, occurred_at)
         SELECT ?, id, ?, ?, ?, ? FROM candidate_credentials
         WHERE id = ? AND review_status = ? AND last_review_action_id = ?`,
      ).bind(
        input.actionId,
        input.actorUserId,
        input.action,
        input.reason,
        input.now,
        input.credentialId,
        nextStatus,
        input.actionId,
      ),
    ]);
    return results.every((result) => Number(result.meta.changes ?? 0) === 1);
  }

  async resolveTarget(resourceType: PrivateDownloadResourceType, resourceId: string): Promise<PrivateDownloadTarget | null> {
    let row: DownloadTargetRow | null;
    if (resourceType === 'owned_resume') {
      row = await this.database.prepare(
        `SELECT rv.id AS resource_id, 'owned_resume' AS resource_type,
                p.user_id AS candidate_user_id, NULL AS organization_id,
                NULL AS credential_review_status,
                NULL AS market_listing_status,
                f.id AS file_id, f.owner_user_id, f.purpose, f.object_key,
                f.original_filename, f.content_type, f.size_bytes, f.sha256,
                f.scan_status, f.created_at, f.deleted_at
         FROM resume_versions rv
         JOIN candidate_profiles p ON p.id = rv.candidate_profile_id
         JOIN private_files f ON f.id = rv.file_id
         WHERE rv.id = ?`,
      ).bind(resourceId).first<DownloadTargetRow>();
    } else if (resourceType === 'application_resume') {
      row = await this.database.prepare(
        `SELECT a.id AS resource_id, 'application_resume' AS resource_type,
                a.candidate_user_id, j.organization_id,
                NULL AS credential_review_status,
                NULL AS market_listing_status,
                f.id AS file_id, f.owner_user_id, f.purpose, f.object_key,
                f.original_filename, f.content_type, f.size_bytes, f.sha256,
                f.scan_status, f.created_at, f.deleted_at
         FROM applications a
         JOIN public_jobs j ON j.id = a.job_id
         JOIN resume_versions rv ON rv.id = a.resume_version_id
         JOIN private_files f ON f.id = rv.file_id
         WHERE a.id = ?`,
      ).bind(resourceId).first<DownloadTargetRow>();
    } else if (resourceType === 'credential_evidence') {
      row = await this.database.prepare(
        `SELECT c.id AS resource_id, 'credential_evidence' AS resource_type,
                p.user_id AS candidate_user_id, NULL AS organization_id,
                c.review_status AS credential_review_status,
                NULL AS market_listing_status,
                f.id AS file_id, f.owner_user_id, f.purpose, f.object_key,
                f.original_filename, f.content_type, f.size_bytes, f.sha256,
                f.scan_status, f.created_at, f.deleted_at
         FROM candidate_credentials c
         JOIN candidate_profiles p ON p.id = c.candidate_profile_id
         JOIN private_files f ON f.id = c.evidence_file_id
         WHERE c.id = ?`,
      ).bind(resourceId).first<DownloadTargetRow>();
    } else {
      row = await this.database.prepare(
        `SELECT f.id AS resource_id, 'market_listing_file' AS resource_type,
                l.owner_user_id AS candidate_user_id, NULL AS organization_id,
                NULL AS credential_review_status, l.status AS market_listing_status,
                p.id AS file_id, p.owner_user_id, p.purpose, p.object_key,
                p.original_filename, p.content_type, p.size_bytes, p.sha256,
                p.scan_status, p.created_at, p.deleted_at
         FROM market_private_files f
         JOIN market_listings l ON l.id = f.listing_id
         JOIN private_files p ON p.id = f.id
         WHERE f.id = ?`,
      ).bind(resourceId).first<DownloadTargetRow>();
    }
    return row ? {
      resourceType: row.resource_type,
      resourceId: row.resource_id,
      file: mapFile(row),
      ownerUserId: row.candidate_user_id,
      ...(row.organization_id ? { organizationId: row.organization_id } : {}),
      ...(row.credential_review_status ? { credentialReviewStatus: row.credential_review_status } : {}),
      ...(row.market_listing_status ? { marketListingStatus: row.market_listing_status } : {}),
    } : null;
  }

  async countActiveTickets(viewerUserId: string, now: string): Promise<number> {
    const row = await this.database.prepare(
      `SELECT COUNT(*) AS count FROM private_download_tickets
       WHERE viewer_user_id = ? AND consumed_at IS NULL AND expires_at > ?`,
    ).bind(viewerUserId, now).first<{ count: number }>();
    return Number(row?.count ?? 0);
  }

  async createTicket(input: { ticket: PrivateDownloadTicketRecord; accessEventId: string }): Promise<boolean> {
    const { ticket } = input;
    const results = await this.database.batch([
      this.database.prepare(
        `INSERT INTO private_download_tickets
          (id, file_id, viewer_user_id, token_hash, resource_type, resource_id,
           created_at, expires_at, consumed_at, creation_access_event_id, consumption_access_event_id)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, NULL)`,
      ).bind(
        ticket.id,
        ticket.fileId,
        ticket.viewerUserId,
        ticket.tokenHash,
        ticket.resourceType,
        ticket.resourceId,
        ticket.createdAt,
        ticket.expiresAt,
        input.accessEventId,
      ),
      this.database.prepare(
        `INSERT INTO private_file_access_events
          (id, file_id, viewer_user_id, action, resource_type, resource_id, occurred_at)
         SELECT creation_access_event_id, file_id, viewer_user_id, 'download_ticket_created',
                resource_type, resource_id, created_at
         FROM private_download_tickets WHERE id = ? AND creation_access_event_id = ?`,
      ).bind(ticket.id, input.accessEventId),
    ]);
    return results.every((result) => Number(result.meta.changes ?? 0) === 1);
  }

  async findTicketByTokenHash(tokenHash: string): Promise<PrivateDownloadTicketRecord | null> {
    const row = await this.database.prepare(
      `SELECT id, file_id, viewer_user_id, token_hash, resource_type, resource_id,
              created_at, expires_at, consumed_at
       FROM private_download_tickets WHERE token_hash = ?`,
    ).bind(tokenHash).first<DownloadTicketRow>();
    return row ? {
      id: row.id,
      fileId: row.file_id,
      viewerUserId: row.viewer_user_id,
      tokenHash: row.token_hash,
      resourceType: row.resource_type,
      resourceId: row.resource_id,
      createdAt: row.created_at,
      expiresAt: row.expires_at,
      ...(row.consumed_at ? { consumedAt: row.consumed_at } : {}),
    } : null;
  }

  async consumeTicket(input: { ticketId: string; consumedAt: string; accessEventId: string }): Promise<boolean> {
    const results = await this.database.batch([
      this.database.prepare(
        `UPDATE private_download_tickets
         SET consumed_at = ?, consumption_access_event_id = ?
         WHERE id = ? AND consumed_at IS NULL AND expires_at > ?`,
      ).bind(input.consumedAt, input.accessEventId, input.ticketId, input.consumedAt),
      this.database.prepare(
        `INSERT INTO private_file_access_events
          (id, file_id, viewer_user_id, action, resource_type, resource_id, occurred_at)
         SELECT consumption_access_event_id, file_id, viewer_user_id, 'download_completed',
                resource_type, resource_id, consumed_at
         FROM private_download_tickets
         WHERE id = ? AND consumption_access_event_id = ?`,
      ).bind(input.ticketId, input.accessEventId),
    ]);
    return results.every((result) => Number(result.meta.changes ?? 0) === 1);
  }
}
