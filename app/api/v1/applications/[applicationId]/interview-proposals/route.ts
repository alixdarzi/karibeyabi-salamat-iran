import type { CreateInterviewProposalBody } from '../../../../../../lib/contracts/application-engagement';
import { OperationalError } from '../../../../../../lib/application/errors';
import { createApplicationEngagementService, applicationIdFromRequest } from '../../../../../../lib/infrastructure/application-engagement-api';
import { operationalFailure, operationalSuccess, readOperationalJson, requireOperationalIdentity } from '../../../../../../lib/infrastructure/operational-api';

export const dynamic = 'force-dynamic';

function validate(body: CreateInterviewProposalBody): void {
  if (!body || !['in_person', 'phone', 'video'].includes(body.method)) {
    throw new OperationalError('validation_error', 'روش مصاحبه معتبر نیست.');
  }
  if (body.locationLabel !== undefined && typeof body.locationLabel !== 'string') {
    throw new OperationalError('validation_error', 'محل مصاحبه معتبر نیست.');
  }
  if (!Array.isArray(body.options) || body.options.some((option) => (
    !option || typeof option.startsAt !== 'string' || typeof option.endsAt !== 'string'
  ))) {
    throw new OperationalError('validation_error', 'زمان‌های مصاحبه معتبر نیستند.');
  }
}

export async function POST(request: Request) {
  try {
    const { database, principal } = await requireOperationalIdentity(request);
    const body = await readOperationalJson<CreateInterviewProposalBody>(request, 8192);
    validate(body);
    const data = await createApplicationEngagementService(database).proposeInterview({
      principal,
      applicationId: applicationIdFromRequest(request),
      proposal: body,
      now: new Date().toISOString(),
    });
    return operationalSuccess(data, 201);
  } catch (error) {
    return operationalFailure(error);
  }
}
