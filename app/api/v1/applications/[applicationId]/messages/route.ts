import type { SendApplicationMessageBody } from '../../../../../../lib/contracts/application-engagement';
import { OperationalError } from '../../../../../../lib/application/errors';
import { createApplicationEngagementService, applicationIdFromRequest } from '../../../../../../lib/infrastructure/application-engagement-api';
import { operationalFailure, operationalSuccess, readOperationalJson, requireOperationalIdentity } from '../../../../../../lib/infrastructure/operational-api';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  try {
    const { database, principal } = await requireOperationalIdentity(request);
    const body = await readOperationalJson<SendApplicationMessageBody>(request, 8192);
    if (typeof body.body !== 'string') throw new OperationalError('validation_error', 'متن پیام معتبر نیست.');
    const data = await createApplicationEngagementService(database).sendMessage({
      principal,
      applicationId: applicationIdFromRequest(request),
      body: body.body,
      now: new Date().toISOString(),
    });
    return operationalSuccess(data, 201);
  } catch (error) {
    return operationalFailure(error);
  }
}
