import { env } from 'cloudflare:workers';
import { buildPilotReadiness } from '../../../../../lib/application/file-security-service';
import { OperationalError } from '../../../../../lib/application/errors';
import { hasStaffCapability } from '../../../../../lib/domain/access-control';
import { PRIVATE_DATA_RETENTION_POLICY } from '../../../../../lib/domain/retention-policy';
import { createMalwareScannerRuntime, type MalwareScannerEnvironment } from '../../../../../lib/infrastructure/http-malware-scanner';
import { createMapProviderRuntime, type MapProviderEnvironment } from '../../../../../lib/infrastructure/map-provider';
import { operationalFailure, operationalSuccess, requireOperationalIdentity } from '../../../../../lib/infrastructure/operational-api';

export const dynamic = 'force-dynamic';

interface PilotEnvironment extends MalwareScannerEnvironment, MapProviderEnvironment {
  RETENTION_POLICY_APPROVED?: string;
  PILOT_SECURITY_REVIEWED_AT?: string;
}

export async function GET(request: Request) {
  try {
    const { principal } = await requireOperationalIdentity(request);
    if (!hasStaffCapability(principal, 'manage_staff')) {
      throw new OperationalError('forbidden', 'فقط مدیر سیستم می‌تواند وضعیت آمادگی پایلوت را ببیند.');
    }
    const configuration = env as unknown as PilotEnvironment;
    const scanner = createMalwareScannerRuntime(configuration);
    const mapRuntime = createMapProviderRuntime(configuration);
    return operationalSuccess(buildPilotReadiness({
      checkedAt: new Date().toISOString(),
      malwareScannerConfigured: scanner.configured,
      malwareScanRequired: scanner.required,
      retentionPolicyApproved: configuration.RETENTION_POLICY_APPROVED === PRIVATE_DATA_RETENTION_POLICY.version,
      securityReviewedAt: configuration.PILOT_SECURITY_REVIEWED_AT,
      mapProvider: mapRuntime.providerName,
      mapProviderReady: mapRuntime.configured,
    }));
  } catch (error) {
    return operationalFailure(error);
  }
}
