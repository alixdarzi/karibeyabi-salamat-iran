import type { ApplicationFormResponse } from '../../../../../../lib/contracts/api-v1';
import { OperationalError } from '../../../../../../lib/application/errors';
import { canEnterPortal } from '../../../../../../lib/domain/access-control';
import { D1ApplicationStore } from '../../../../../../lib/infrastructure/d1-application-store';
import { operationalFailure, operationalSuccess, requireOperationalIdentity } from '../../../../../../lib/infrastructure/operational-api';

export const dynamic = 'force-dynamic';

function jobIdFrom(request: Request): string {
  const parts = new URL(request.url).pathname.split('/').filter(Boolean);
  return decodeURIComponent(parts.at(-2) ?? '');
}

export async function GET(request: Request) {
  try {
    const { database, principal } = await requireOperationalIdentity(request);
    if (!canEnterPortal(principal, 'candidate')) throw new OperationalError('forbidden', 'فقط کارجوی فعال می‌تواند فرم درخواست را ببیند.');
    const jobId = jobIdFrom(request);
    const store = new D1ApplicationStore(database);
    const job = await store.findJobById(jobId);
    if (!job) throw new OperationalError('not_found', 'فرصت شغلی پیدا نشد.');
    if (!['published_pending_review', 'active_verified'].includes(job.status) || (job.expiresAt && Date.parse(job.expiresAt) <= Date.now())) {
      throw new OperationalError('conflict', 'این فرصت در حال حاضر درخواست تازه نمی‌پذیرد.');
    }
    const questions = (await store.listJobQuestions(jobId)).slice(0, 10);
    const result: ApplicationFormResponse = { jobId, questions };
    return operationalSuccess(result);
  } catch (error) {
    return operationalFailure(error);
  }
}
