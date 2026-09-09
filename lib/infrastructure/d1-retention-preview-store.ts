import type { RetentionInventory, RetentionPreviewRepository } from '../application/retention-preview-service.js';
import { ensureAbuseReportPersistence } from './d1-abuse-report-store.js';
import { ensureApplicationPersistence } from './d1-application-store.js';
import { ensureCredentialFilePersistence } from './d1-credential-file-store.js';
import { ensureJobPersistence } from './d1-job-store.js';
import { ensureMarketConversationPersistence } from './d1-market-conversation-store.js';
import { ensureMarketListingReportPersistence } from './d1-market-listing-report-store.js';
import { ensureMarketPersistence } from './d1-market-store.js';

const referencedFilePredicate = `(
  EXISTS (SELECT 1 FROM candidate_profiles p WHERE p.photo_file_id = f.id)
  OR EXISTS (SELECT 1 FROM resume_versions r WHERE r.file_id = f.id)
  OR EXISTS (SELECT 1 FROM application_answers a WHERE a.file_id = f.id)
  OR EXISTS (SELECT 1 FROM candidate_credentials c WHERE c.evidence_file_id = f.id)
  OR EXISTS (SELECT 1 FROM market_private_files m WHERE m.id = f.id AND m.deleted_at IS NULL)
)`;

async function count(database: D1Database, sql: string, values: unknown[] = []): Promise<number> {
  const row = await database.prepare(sql).bind(...values).first<{ count: number }>();
  return Number(row?.count ?? 0);
}

export async function ensureRetentionPreviewPersistence(database: D1Database): Promise<void> {
  await ensureJobPersistence(database);
  await ensureApplicationPersistence(database);
  await ensureMarketPersistence(database);
  await ensureCredentialFilePersistence(database);
  await ensureAbuseReportPersistence(database);
  await ensureMarketConversationPersistence(database);
  await ensureMarketListingReportPersistence(database);
}

export class D1RetentionPreviewStore implements RetentionPreviewRepository {
  constructor(private readonly database: D1Database) {}

  async readInventory(input: {
    generatedAt: string;
    unclaimedUploadCutoffAt: string;
    blockedFileCutoffAt: string;
    consumedTicketAuditCutoffAt: string;
    accountRecoveryCutoffAt: string;
  }): Promise<RetentionInventory> {
    const [
      unclaimedPrivateFiles,
      blockedOrFailedPrivateFiles,
      expiredUploadTickets,
      consumedUploadTicketsPastAuditWindow,
      deletionPendingAccounts,
      accountsPastRecoveryWindow,
      protectedReferencedFiles,
      applicationReportHolds,
      marketMessageReportHolds,
      marketListingReportHolds,
    ] = await Promise.all([
      count(this.database,
        `SELECT COUNT(DISTINCT f.id) AS count FROM private_files f
         JOIN private_upload_tickets t ON t.file_id = f.id
         WHERE f.deleted_at IS NULL AND t.consumed_at IS NULL AND t.expires_at <= ?
           AND f.created_at <= ? AND NOT ${referencedFilePredicate}`,
        [input.generatedAt, input.unclaimedUploadCutoffAt]),
      count(this.database,
        `SELECT COUNT(*) AS count FROM private_files f
         WHERE f.deleted_at IS NULL AND f.scan_status IN ('blocked', 'failed')
           AND f.created_at <= ? AND NOT ${referencedFilePredicate}`,
        [input.blockedFileCutoffAt]),
      count(this.database,
        `SELECT COUNT(*) AS count FROM private_upload_tickets
         WHERE consumed_at IS NULL AND expires_at <= ? AND created_at <= ?`,
        [input.generatedAt, input.unclaimedUploadCutoffAt]),
      count(this.database,
        `SELECT COUNT(*) AS count FROM private_upload_tickets
         WHERE consumed_at IS NOT NULL AND consumed_at <= ?`,
        [input.consumedTicketAuditCutoffAt]),
      count(this.database,
        `SELECT COUNT(*) AS count FROM app_users
         WHERE account_status = 'deletion_pending' AND deletion_requested_at IS NOT NULL`),
      count(this.database,
        `SELECT COUNT(*) AS count FROM app_users
         WHERE account_status = 'deletion_pending' AND deletion_requested_at <= ?`,
        [input.accountRecoveryCutoffAt]),
      count(this.database,
        `SELECT COUNT(*) AS count FROM private_files f
         WHERE f.deleted_at IS NULL AND ${referencedFilePredicate}`),
      count(this.database, `SELECT COUNT(*) AS count FROM abuse_reports WHERE status = 'open'`),
      count(this.database, `SELECT COUNT(*) AS count FROM market_message_reports WHERE status = 'open'`),
      count(this.database, `SELECT COUNT(*) AS count FROM market_listing_reports WHERE status = 'open'`),
    ]);
    return {
      unclaimedPrivateFiles,
      blockedOrFailedPrivateFiles,
      expiredUploadTickets,
      consumedUploadTicketsPastAuditWindow,
      deletionPendingAccounts,
      accountsPastRecoveryWindow,
      protectedReferencedFiles,
      openReportHolds: applicationReportHolds + marketMessageReportHolds + marketListingReportHolds,
    };
  }
}
