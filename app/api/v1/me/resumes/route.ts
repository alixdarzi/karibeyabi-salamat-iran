import type { CreateResumeVersionBody } from '../../../../../lib/contracts/api-v1';
import { createCandidateProfileService, createResumeUploadService } from '../../../../../lib/infrastructure/resume-upload-api';
import { operationalFailure, operationalSuccess, readOperationalJson, requireOperationalIdentity } from '../../../../../lib/infrastructure/operational-api';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  try {
    const { database, principal } = await requireOperationalIdentity(request);
    const body = await readOperationalJson<CreateResumeVersionBody>(request);
    await createResumeUploadService(database).createResumeVersion(principal, body, new Date().toISOString());
    return operationalSuccess(await createCandidateProfileService(database).read(principal), 201);
  } catch (error) {
    return operationalFailure(error);
  }
}
