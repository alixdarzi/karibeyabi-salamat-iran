import type { MarkNotificationsReadBody } from '../../../../lib/contracts/application-engagement';
import { OperationalError } from '../../../../lib/application/errors';
import { createApplicationEngagementService } from '../../../../lib/infrastructure/application-engagement-api';
import { operationalFailure, operationalSuccess, readOperationalJson, requireOperationalIdentity } from '../../../../lib/infrastructure/operational-api';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const { database, principal } = await requireOperationalIdentity(request);
    return operationalSuccess(await createApplicationEngagementService(database).listNotifications(principal));
  } catch (error) {
    return operationalFailure(error);
  }
}

export async function PATCH(request: Request) {
  try {
    const { database, principal } = await requireOperationalIdentity(request);
    const body = await readOperationalJson<MarkNotificationsReadBody>(request, 8192);
    if (!Array.isArray(body.notificationIds) || body.notificationIds.some((id) => typeof id !== 'string')) {
      throw new OperationalError('validation_error', 'فهرست اعلان‌ها معتبر نیست.');
    }
    return operationalSuccess(await createApplicationEngagementService(database).markNotificationsRead({
      principal,
      notificationIds: body.notificationIds,
      now: new Date().toISOString(),
    }));
  } catch (error) {
    return operationalFailure(error);
  }
}
