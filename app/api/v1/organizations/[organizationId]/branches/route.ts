import type { CreateEmployerBranchBody } from '../../../../../../lib/contracts/employer-workspace';
import { createEmployerWorkspaceService, employerRouteIds } from '../../../../../../lib/infrastructure/employer-workspace-api';
import { operationalFailure, operationalSuccess, readOperationalJson, requireOperationalIdentity } from '../../../../../../lib/infrastructure/operational-api';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  try {
    const { database, principal } = await requireOperationalIdentity(request);
    const body = await readOperationalJson<CreateEmployerBranchBody>(request, 8192);
    const service = await createEmployerWorkspaceService(database);
    return operationalSuccess(await service.createBranch(
      principal,
      employerRouteIds(request).organizationId,
      body,
      new Date().toISOString(),
    ), 201);
  } catch (error) {
    return operationalFailure(error);
  }
}
