import { loadPublicOrganizations } from '../../../../lib/infrastructure/public-organization-source';
import type { CreateEmployerOrganizationBody } from '../../../../lib/contracts/employer-workspace';
import { createEmployerWorkspaceService } from '../../../../lib/infrastructure/employer-workspace-api';
import { operationalFailure, operationalSuccess, readOperationalJson, requireOperationalIdentity } from '../../../../lib/infrastructure/operational-api';

export const dynamic = 'force-dynamic';

export async function GET() {
  const result = await loadPublicOrganizations();
  return Response.json(result, { headers: { 'Cache-Control': 'no-store, max-age=0' } });
}

export async function POST(request: Request) {
  try {
    const { database, principal } = await requireOperationalIdentity(request);
    const body = await readOperationalJson<CreateEmployerOrganizationBody>(request, 8192);
    const service = await createEmployerWorkspaceService(database);
    return operationalSuccess(await service.createOrganization(principal, body, new Date().toISOString()), 201);
  } catch (error) {
    return operationalFailure(error);
  }
}
