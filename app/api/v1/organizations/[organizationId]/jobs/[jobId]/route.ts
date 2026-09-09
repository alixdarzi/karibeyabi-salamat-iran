import type { UpdateEmployerJobBody } from '../../../../../../../lib/contracts/employer-workspace';
import { createEmployerWorkspaceService, employerRouteIds } from '../../../../../../../lib/infrastructure/employer-workspace-api';
import { operationalFailure, operationalSuccess, readOperationalJson, requireOperationalIdentity } from '../../../../../../../lib/infrastructure/operational-api';

export const dynamic = 'force-dynamic';

export async function PATCH(request: Request) {
  try {
    const { database, principal } = await requireOperationalIdentity(request);
    const body = await readOperationalJson<UpdateEmployerJobBody>(request, 4096);
    const ids = employerRouteIds(request);
    const service = await createEmployerWorkspaceService(database);
    return operationalSuccess(await service.transitionJob(
      principal,
      ids.organizationId,
      ids.jobId,
      body,
      new Date().toISOString(),
    ));
  } catch (error) {
    return operationalFailure(error);
  }
}
