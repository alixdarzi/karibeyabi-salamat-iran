import { createEmployerWorkspaceService, employerRouteIds } from '../../../../../../lib/infrastructure/employer-workspace-api';
import { operationalFailure, operationalSuccess, requireOperationalIdentity } from '../../../../../../lib/infrastructure/operational-api';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const { database, principal } = await requireOperationalIdentity(request);
    const service = await createEmployerWorkspaceService(database);
    return operationalSuccess(await service.read(
      principal,
      employerRouteIds(request).organizationId,
      new Date().toISOString(),
    ));
  } catch (error) {
    return operationalFailure(error);
  }
}
