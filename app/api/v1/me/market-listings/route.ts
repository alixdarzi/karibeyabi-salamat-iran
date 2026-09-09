import type { CreateMarketListingBody } from '../../../../../lib/contracts/market-operations';
import { createMarketOperationsService } from '../../../../../lib/infrastructure/market-operations-api';
import { operationalFailure, operationalSuccess, readOperationalJson, requireOperationalIdentity } from '../../../../../lib/infrastructure/operational-api';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const { database, principal } = await requireOperationalIdentity(request);
    return operationalSuccess(await (await createMarketOperationsService(database)).readMine(principal));
  } catch (error) {
    return operationalFailure(error);
  }
}

export async function POST(request: Request) {
  try {
    const { database, principal } = await requireOperationalIdentity(request);
    const body = await readOperationalJson<CreateMarketListingBody>(request, 32 * 1024);
    const workspace = await (await createMarketOperationsService(database)).create(principal, body, new Date().toISOString());
    return operationalSuccess(workspace, 201);
  } catch (error) {
    return operationalFailure(error);
  }
}
