import { env } from 'cloudflare:workers';
import { RetentionPreviewService } from '../../../../../lib/application/retention-preview-service';
import { PRIVATE_DATA_RETENTION_POLICY } from '../../../../../lib/domain/retention-policy';
import { D1RetentionPreviewStore, ensureRetentionPreviewPersistence } from '../../../../../lib/infrastructure/d1-retention-preview-store';
import { operationalFailure, operationalSuccess, requireOperationalIdentity } from '../../../../../lib/infrastructure/operational-api';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const { database, principal } = await requireOperationalIdentity(request);
    await ensureRetentionPreviewPersistence(database);
    const configuration = env as unknown as { RETENTION_POLICY_APPROVED?: string };
    const service = new RetentionPreviewService(new D1RetentionPreviewStore(database));
    return operationalSuccess(await service.read(
      principal,
      new Date().toISOString(),
      configuration.RETENTION_POLICY_APPROVED === PRIVATE_DATA_RETENTION_POLICY.version,
    ));
  } catch (error) {
    return operationalFailure(error);
  }
}
