import type { GrantAdminEntitlementBody } from '../../../../../../../lib/contracts/admin-operations';
import { adminRouteIds, createAdminOperationsService } from '../../../../../../../lib/infrastructure/admin-operations-api';
import { operationalFailure, operationalSuccess, readOperationalJson, requireOperationalIdentity } from '../../../../../../../lib/infrastructure/operational-api';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  try {
    const { database, principal } = await requireOperationalIdentity(request);
    const body = await readOperationalJson<GrantAdminEntitlementBody>(request, 4096);
    const service = await createAdminOperationsService(database);
    return operationalSuccess(await service.grantEntitlement(
      principal,
      adminRouteIds(request).organizationId,
      body,
      new Date().toISOString(),
    ), 201);
  } catch (error) {
    return operationalFailure(error);
  }
}
