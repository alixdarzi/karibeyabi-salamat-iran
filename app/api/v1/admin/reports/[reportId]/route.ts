import { createAbuseReportService, reportIdFromRequest } from '../../../../../../lib/infrastructure/abuse-report-api';
import { operationalFailure, operationalSuccess, requireOperationalIdentity } from '../../../../../../lib/infrastructure/operational-api';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const { database, principal } = await requireOperationalIdentity(request);
    const service = await createAbuseReportService(database);
    return operationalSuccess(await service.readDetail(principal, reportIdFromRequest(request), new Date().toISOString()));
  } catch (error) {
    return operationalFailure(error);
  }
}
