import type { CreateAbuseReportBody } from '../../../../lib/contracts/abuse-reports';
import { createAbuseReportService } from '../../../../lib/infrastructure/abuse-report-api';
import {
  operationalFailure,
  operationalSuccess,
  readOperationalJson,
  requireOperationalIdentity,
} from '../../../../lib/infrastructure/operational-api';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  try {
    const { database, principal } = await requireOperationalIdentity(request);
    const body = await readOperationalJson<CreateAbuseReportBody>(request, 8192);
    const service = await createAbuseReportService(database);
    return operationalSuccess(await service.create(principal, body, new Date().toISOString()), 201);
  } catch (error) {
    return operationalFailure(error);
  }
}
