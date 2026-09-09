import type { ReviewAdminMarketListingBody } from '../../../../../../../lib/contracts/market-operations';
import { createMarketOperationsService } from '../../../../../../../lib/infrastructure/market-operations-api';
import { operationalFailure, operationalSuccess, readOperationalJson, requireOperationalIdentity } from '../../../../../../../lib/infrastructure/operational-api';

export const dynamic = 'force-dynamic';

function listingIdFrom(request: Request): string {
  const parts = new URL(request.url).pathname.split('/').filter(Boolean);
  return decodeURIComponent(parts.at(-2) ?? '');
}

export async function POST(request: Request) {
  try {
    const { database, principal } = await requireOperationalIdentity(request);
    const body = await readOperationalJson<ReviewAdminMarketListingBody>(request);
    return operationalSuccess(await (await createMarketOperationsService(database)).moderate(
      principal,
      listingIdFrom(request),
      body,
      new Date().toISOString(),
    ));
  } catch (error) {
    return operationalFailure(error);
  }
}
