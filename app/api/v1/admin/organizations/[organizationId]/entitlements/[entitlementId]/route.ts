import type { RevokeAdminEntitlementBody } from '../../../../../../../../lib/contracts/admin-operations';
import { adminRouteIds, createAdminOperationsService } from '../../../../../../../../lib/infrastructure/admin-operations-api';
import { operationalFailure, operationalSuccess, readOperationalJson, requireOperationalIdentity } from '../../../../../../../../lib/infrastructure/operational-api';

export const dynamic = 'force-dynamic';

export async function DELETE(request: Request) {
  try {
    const { database, principal } = await requireOperationalIdentity(request);
    const body = await readOperationalJson<RevokeAdminEntitlementBody>(request, 2048);
    const ids = adminRouteIds(request);
    const service = await createAdminOperationsService(database);
    return operationalSuccess(await service.revokeEntitlement(
      principal,
      ids.organizationId,
      ids.entitlementId,
      body,
      new Date().toISOString(),
    ));
  } catch (error) {
    return operationalFailure(error);
  }
}
