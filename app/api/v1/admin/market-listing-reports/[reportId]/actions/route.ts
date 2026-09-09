import type { ResolveMarketListingReportBody } from '../../../../../../../lib/contracts/market-listing-reports';
import { createMarketListingReportService } from '../../../../../../../lib/infrastructure/market-listing-report-api';
import { operationalFailure, operationalSuccess, readOperationalJson, requireOperationalIdentity } from '../../../../../../../lib/infrastructure/operational-api';

export const dynamic = 'force-dynamic';

function reportId(request: Request): string {
  const parts = new URL(request.url).pathname.split('/').filter(Boolean);
  return decodeURIComponent(parts.at(-2) ?? '');
}

export async function POST(request: Request) {
  try {
    const { database, principal } = await requireOperationalIdentity(request);
    const body = await readOperationalJson<ResolveMarketListingReportBody>(request);
    return operationalSuccess(await (await createMarketListingReportService(database)).resolve(principal, reportId(request), body, new Date().toISOString()));
  } catch (error) {
    return operationalFailure(error);
  }
}
