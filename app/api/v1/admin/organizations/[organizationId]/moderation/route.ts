import type { ModerateAdminOrganizationBody } from '../../../../../../../lib/contracts/admin-operations';
import { adminRouteIds, createAdminOperationsService } from '../../../../../../../lib/infrastructure/admin-operations-api';
import { operationalFailure, operationalSuccess, readOperationalJson, requireOperationalIdentity } from '../../../../../../../lib/infrastructure/operational-api';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  try {
    const { database, principal } = await requireOperationalIdentity(request);
    const body = await readOperationalJson<ModerateAdminOrganizationBody>(request, 4096);
    const service = await createAdminOperationsService(database);
    return operationalSuccess(await service.moderateOrganization(
      principal,
      adminRouteIds(request).organizationId,
      body,
      new Date().toISOString(),
    ));
  } catch (error) {
    return operationalFailure(error);
  }
}
