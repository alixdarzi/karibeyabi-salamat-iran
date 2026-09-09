import type { ResolveAbuseReportBody } from '../../../../../../../lib/contracts/abuse-reports';
import { createAbuseReportService, reportIdFromRequest } from '../../../../../../../lib/infrastructure/abuse-report-api';
import {
  operationalFailure,
  operationalSuccess,
  readOperationalJson,
  requireOperationalIdentity,
} from '../../../../../../../lib/infrastructure/operational-api';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  try {
    const { database, principal } = await requireOperationalIdentity(request);
    const body = await readOperationalJson<ResolveAbuseReportBody>(request, 8192);
    const service = await createAbuseReportService(database);
    return operationalSuccess(await service.resolve(
      principal,
      reportIdFromRequest(request),
      body,
      new Date().toISOString(),
    ));
  } catch (error) {
    return operationalFailure(error);
  }
}
