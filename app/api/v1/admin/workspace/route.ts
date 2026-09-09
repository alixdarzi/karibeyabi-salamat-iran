import { createAdminOperationsService } from '../../../../../lib/infrastructure/admin-operations-api';
import { operationalFailure, operationalSuccess, requireOperationalIdentity } from '../../../../../lib/infrastructure/operational-api';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const { database, principal } = await requireOperationalIdentity(request);
    const service = await createAdminOperationsService(database);
    return operationalSuccess(await service.read(principal));
  } catch (error) {
    return operationalFailure(error);
  }
}
