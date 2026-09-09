import type { CreateApplicationBody } from '../../../../../../lib/contracts/api-v1';
import { ApplicationSubmissionService } from '../../../../../../lib/application/application-submission-service';
import { OperationalError } from '../../../../../../lib/application/errors';
import { D1ApplicationStore } from '../../../../../../lib/infrastructure/d1-application-store';
import { operationalFailure, operationalSuccess, readOperationalJson, requireOperationalIdentity } from '../../../../../../lib/infrastructure/operational-api';

export const dynamic = 'force-dynamic';

function jobIdFrom(request: Request): string {
  const parts = new URL(request.url).pathname.split('/').filter(Boolean);
  return decodeURIComponent(parts.at(-2) ?? '');
}

function validateBody(body: CreateApplicationBody): void {
  if (typeof body.resumeVersionId !== 'string' || !body.resumeVersionId.trim()) {
    throw new OperationalError('validation_error', 'نسخه رزومه باید انتخاب شود.');
  }
  if (!Array.isArray(body.answers) || body.answers.length > 10) {
    throw new OperationalError('validation_error', 'پاسخ‌های فرم درخواست معتبر نیست.');
  }
  for (const answer of body.answers) {
    const validValue = typeof answer?.value === 'string'
      || typeof answer?.value === 'number'
      || typeof answer?.value === 'boolean'
      || (Array.isArray(answer?.value) && answer.value.every((item) => typeof item === 'string'));
    if (!answer || typeof answer.questionId !== 'string' || !answer.questionId.trim() || !validValue) {
      throw new OperationalError('validation_error', 'یکی از پاسخ‌های فرم درخواست معتبر نیست.');
    }
    if (answer.fileId !== undefined && typeof answer.fileId !== 'string') {
      throw new OperationalError('validation_error', 'شناسه فایل پاسخ معتبر نیست.');
    }
  }
}

export async function POST(request: Request) {
  try {
    const { database, principal } = await requireOperationalIdentity(request);
    const body = await readOperationalJson<CreateApplicationBody>(request, 32768);
    validateBody(body);
    const store = new D1ApplicationStore(database);
    const application = await new ApplicationSubmissionService({
      reader: store,
      applications: store,
      privateFiles: store,
      ids: { create: () => crypto.randomUUID() },
    }).submit({
      principal,
      jobId: jobIdFrom(request),
      resumeVersionId: body.resumeVersionId.trim(),
      answers: body.answers,
      now: new Date().toISOString(),
    });
    return operationalSuccess(application, 201);
  } catch (error) {
    return operationalFailure(error);
  }
}
