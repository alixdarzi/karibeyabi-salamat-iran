import type { UpdateCandidateApplicationBody } from '../../../../../../lib/contracts/api-v1';
import { ApplicationWorkflowService } from '../../../../../../lib/application/application-workflow-service';
import { OperationalError } from '../../../../../../lib/application/errors';
import { D1ApplicationStore } from '../../../../../../lib/infrastructure/d1-application-store';
import { operationalFailure, operationalSuccess, readOperationalJson, requireOperationalIdentity } from '../../../../../../lib/infrastructure/operational-api';

export const dynamic = 'force-dynamic';

function applicationIdFrom(request: Request): string {
  return decodeURIComponent(new URL(request.url).pathname.split('/').filter(Boolean).pop() ?? '');
}

export async function PATCH(request: Request) {
  try {
    const { database, principal } = await requireOperationalIdentity(request);
    const body = await readOperationalJson<UpdateCandidateApplicationBody>(request);
    if (!['withdraw', 'confirm_hire', 'decline_hire'].includes(body.action)) {
      throw new OperationalError('validation_error', 'اقدام درخواستی معتبر نیست.');
    }
    if (body.reason !== undefined && typeof body.reason !== 'string') {
      throw new OperationalError('validation_error', 'دلیل اقدام باید متن باشد.');
    }
    const service = new ApplicationWorkflowService({
      repository: new D1ApplicationStore(database),
      ids: { create: () => crypto.randomUUID() },
    });
    const applicationId = applicationIdFrom(request);
    const now = new Date().toISOString();
    const item = body.action === 'withdraw'
      ? await service.withdrawAsCandidate({ principal, applicationId, now, reason: body.reason })
      : await service.respondToSelection({
        principal,
        applicationId,
        response: body.action === 'confirm_hire' ? 'confirmed' : 'declined',
        now,
        reason: body.reason,
      });
    return operationalSuccess(item);
  } catch (error) {
    return operationalFailure(error);
  }
}
