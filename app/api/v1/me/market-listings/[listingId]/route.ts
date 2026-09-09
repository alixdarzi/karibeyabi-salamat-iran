import type { ResubmitMarketListingBody } from '../../../../../../lib/contracts/market-operations';
import { createMarketOperationsService } from '../../../../../../lib/infrastructure/market-operations-api';
import { operationalFailure, operationalSuccess, readOperationalJson, requireOperationalIdentity } from '../../../../../../lib/infrastructure/operational-api';

export const dynamic = 'force-dynamic';

function listingIdFrom(request: Request): string {
  return decodeURIComponent(new URL(request.url).pathname.split('/').filter(Boolean).at(-1) ?? '');
}

export async function PATCH(request: Request) {
  try {
    const { database, principal } = await requireOperationalIdentity(request);
    const body = await readOperationalJson<ResubmitMarketListingBody>(request, 32 * 1024);
    return operationalSuccess(await (await createMarketOperationsService(database)).resubmit(
      principal,
      listingIdFrom(request),
      body,
      new Date().toISOString(),
    ));
  } catch (error) {
    return operationalFailure(error);
  }
}
