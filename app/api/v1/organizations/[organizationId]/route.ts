import { loadPublicOrganization } from '../../../../../lib/infrastructure/public-organization-source';
import type { UpdateEmployerOrganizationBody } from '../../../../../lib/contracts/employer-workspace';
import { createEmployerWorkspaceService, employerRouteIds } from '../../../../../lib/infrastructure/employer-workspace-api';
import { operationalFailure, operationalSuccess, readOperationalJson, requireOperationalIdentity } from '../../../../../lib/infrastructure/operational-api';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const organizationId = decodeURIComponent(new URL(request.url).pathname.split('/').filter(Boolean).pop() ?? '');
  const result = await loadPublicOrganization(organizationId);
  if (!result) return Response.json({ error: 'مرکز پیدا نشد.' }, { status: 404 });
  return Response.json(result, { headers: { 'Cache-Control': 'no-store, max-age=0' } });
}

export async function PATCH(request: Request) {
  try {
    const { database, principal } = await requireOperationalIdentity(request);
    const body = await readOperationalJson<UpdateEmployerOrganizationBody>(request, 8192);
    const service = await createEmployerWorkspaceService(database);
    return operationalSuccess(await service.updateOrganization(
      principal,
      employerRouteIds(request).organizationId,
      body,
      new Date().toISOString(),
    ));
  } catch (error) {
    return operationalFailure(error);
  }
}
