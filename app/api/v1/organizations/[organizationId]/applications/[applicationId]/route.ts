import type { UpdateEmployerApplicationBody } from '../../../../../../../lib/contracts/api-v1';
import { ApplicationWorkflowService } from '../../../../../../../lib/application/application-workflow-service';
import { OperationalError } from '../../../../../../../lib/application/errors';
import { D1ApplicationStore } from '../../../../../../../lib/infrastructure/d1-application-store';
import { operationalFailure, operationalSuccess, readOperationalJson, requireOperationalIdentity } from '../../../../../../../lib/infrastructure/operational-api';

export const dynamic = 'force-dynamic';

function routeIds(request: Request): { organizationId: string; applicationId: string } {
  const parts = new URL(request.url).pathname.split('/').filter(Boolean).map(decodeURIComponent);
  return {
    organizationId: parts[parts.indexOf('organizations') + 1] ?? '',
    applicationId: parts[parts.indexOf('applications') + 1] ?? '',
  };
}

export async function PATCH(request: Request) {
  try {
    const { database, principal } = await requireOperationalIdentity(request);
    const body = await readOperationalJson<UpdateEmployerApplicationBody>(request);
    if (!['viewed', 'under_review', 'interview_proposed', 'interview_scheduled', 'selected', 'rejected'].includes(body.status)) {
      throw new OperationalError('validation_error', 'مرحله درخواست معتبر نیست.');
    }
    if (body.reason !== undefined && typeof body.reason !== 'string') {
      throw new OperationalError('validation_error', 'دلیل تغییر مرحله باید متن باشد.');
    }
    const ids = routeIds(request);
    const repository = new D1ApplicationStore(database);
    const existing = await repository.findWorkflowItemById(ids.applicationId);
    if (!existing || existing.job.organizationId !== ids.organizationId) {
      throw new OperationalError('not_found', 'درخواست برای این مرکز پیدا نشد.');
    }
    const service = new ApplicationWorkflowService({
      repository,
      ids: { create: () => crypto.randomUUID() },
    });
    return operationalSuccess(await service.transitionAsEmployer({
      principal,
      applicationId: ids.applicationId,
      nextStatus: body.status,
      now: new Date().toISOString(),
      reason: body.reason,
    }));
  } catch (error) {
    return operationalFailure(error);
  }
}
