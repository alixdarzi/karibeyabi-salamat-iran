import { createMarketListingReportService } from '../../../../../lib/infrastructure/market-listing-report-api';
import { operationalFailure, operationalSuccess, requireOperationalIdentity } from '../../../../../lib/infrastructure/operational-api';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const { database, principal } = await requireOperationalIdentity(request);
    return operationalSuccess(await (await createMarketListingReportService(database)).list(principal));
  } catch (error) {
    return operationalFailure(error);
  }
}
