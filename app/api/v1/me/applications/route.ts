import { ApplicationWorkflowService } from '../../../../../lib/application/application-workflow-service';
import { D1ApplicationStore } from '../../../../../lib/infrastructure/d1-application-store';
import { operationalFailure, operationalSuccess, requireOperationalIdentity } from '../../../../../lib/infrastructure/operational-api';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const { database, principal } = await requireOperationalIdentity(request);
    const service = new ApplicationWorkflowService({
      repository: new D1ApplicationStore(database),
      ids: { create: () => crypto.randomUUID() },
    });
    return operationalSuccess(await service.listCandidateApplications(principal));
  } catch (error) {
    return operationalFailure(error);
  }
}
