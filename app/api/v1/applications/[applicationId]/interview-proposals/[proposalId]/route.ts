import type { RespondToInterviewProposalBody } from '../../../../../../../lib/contracts/application-engagement';
import { OperationalError } from '../../../../../../../lib/application/errors';
import {
  createApplicationEngagementService,
  applicationIdFromRequest,
  proposalIdFromRequest,
} from '../../../../../../../lib/infrastructure/application-engagement-api';
import { operationalFailure, operationalSuccess, readOperationalJson, requireOperationalIdentity } from '../../../../../../../lib/infrastructure/operational-api';

export const dynamic = 'force-dynamic';

export async function PATCH(request: Request) {
  try {
    const { database, principal } = await requireOperationalIdentity(request);
    const body = await readOperationalJson<RespondToInterviewProposalBody>(request);
    if (!['select', 'decline'].includes(body.action)) {
      throw new OperationalError('validation_error', 'پاسخ مصاحبه معتبر نیست.');
    }
    if (body.optionId !== undefined && typeof body.optionId !== 'string') {
      throw new OperationalError('validation_error', 'زمان انتخاب‌شده معتبر نیست.');
    }
    const data = await createApplicationEngagementService(database).respondToInterview({
      principal,
      applicationId: applicationIdFromRequest(request),
      proposalId: proposalIdFromRequest(request),
      response: body,
      now: new Date().toISOString(),
    });
    return operationalSuccess(data);
  } catch (error) {
    return operationalFailure(error);
  }
}
