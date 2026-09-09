import { ApplicationWorkflowService } from '../../../../../../../../lib/application/application-workflow-service';
import { OperationalError } from '../../../../../../../../lib/application/errors';
import { D1ApplicationStore } from '../../../../../../../../lib/infrastructure/d1-application-store';
import { operationalFailure, operationalSuccess, requireOperationalIdentity } from '../../../../../../../../lib/infrastructure/operational-api';

export const dynamic = 'force-dynamic';

function routeIds(request: Request): { organizationId: string; jobId: string } {
  const parts = new URL(request.url).pathname.split('/').filter(Boolean).map(decodeURIComponent);
  return {
    organizationId: parts[parts.indexOf('organizations') + 1] ?? '',
    jobId: parts[parts.indexOf('jobs') + 1] ?? '',
  };
}

export async function GET(request: Request) {
  try {
    const { database, principal } = await requireOperationalIdentity(request);
    const ids = routeIds(request);
    const repository = new D1ApplicationStore(database);
    const actualOrganizationId = await repository.findJobOrganizationId(ids.jobId);
    if (!actualOrganizationId || actualOrganizationId !== ids.organizationId) {
      throw new OperationalError('not_found', 'آگهی برای این مرکز پیدا نشد.');
    }
    const service = new ApplicationWorkflowService({
      repository,
      ids: { create: () => crypto.randomUUID() },
    });
    return operationalSuccess(await service.listEmployerApplicants({ principal, jobId: ids.jobId }));
  } catch (error) {
    return operationalFailure(error);
  }
}
