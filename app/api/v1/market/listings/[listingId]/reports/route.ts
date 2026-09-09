import type { CreateMarketListingReportBody } from '../../../../../../../lib/contracts/market-listing-reports';
import { createMarketListingReportService } from '../../../../../../../lib/infrastructure/market-listing-report-api';
import { operationalFailure, operationalSuccess, readOperationalJson, requireOperationalIdentity } from '../../../../../../../lib/infrastructure/operational-api';

export const dynamic = 'force-dynamic';

function listingId(request: Request): string {
  const parts = new URL(request.url).pathname.split('/').filter(Boolean);
  return decodeURIComponent(parts.at(-2) ?? '');
}

export async function POST(request: Request) {
  try {
    const { database, principal } = await requireOperationalIdentity(request);
    const body = await readOperationalJson<CreateMarketListingReportBody>(request, 8 * 1024);
    return operationalSuccess(await (await createMarketListingReportService(database)).create(principal, listingId(request), body, new Date().toISOString()), 201);
  } catch (error) {
    return operationalFailure(error);
  }
}
