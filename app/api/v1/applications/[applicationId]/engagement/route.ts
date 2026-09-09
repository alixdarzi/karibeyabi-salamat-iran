import { createApplicationEngagementService, applicationIdFromRequest } from '../../../../../../lib/infrastructure/application-engagement-api';
import { operationalFailure, operationalSuccess, requireOperationalIdentity } from '../../../../../../lib/infrastructure/operational-api';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const { database, principal } = await requireOperationalIdentity(request);
    const data = await createApplicationEngagementService(database).read({
      principal,
      applicationId: applicationIdFromRequest(request),
      now: new Date().toISOString(),
    });
    return operationalSuccess(data);
  } catch (error) {
    return operationalFailure(error);
  }
}
