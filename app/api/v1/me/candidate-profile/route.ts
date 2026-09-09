import type { UpdateCandidateProfileBody } from '../../../../../lib/contracts/api-v1';
import { CandidateProfileService } from '../../../../../lib/application/candidate-profile-service';
import { D1ApplicationStore } from '../../../../../lib/infrastructure/d1-application-store';
import { operationalFailure, operationalSuccess, readOperationalJson, requireOperationalIdentity } from '../../../../../lib/infrastructure/operational-api';

export const dynamic = 'force-dynamic';

function serviceFor(database: D1Database): CandidateProfileService {
  const store = new D1ApplicationStore(database);
  return new CandidateProfileService({
    profiles: store,
    privateFiles: store,
    ids: { create: () => crypto.randomUUID() },
  });
}

export async function GET(request: Request) {
  try {
    const { database, principal } = await requireOperationalIdentity(request);
    return operationalSuccess(await serviceFor(database).read(principal));
  } catch (error) {
    return operationalFailure(error);
  }
}

export async function PATCH(request: Request) {
  try {
    const { database, principal } = await requireOperationalIdentity(request);
    const body = await readOperationalJson<UpdateCandidateProfileBody>(request, 8192);
    const bundle = await serviceFor(database).update(principal, body, new Date().toISOString());
    return operationalSuccess(bundle);
  } catch (error) {
    return operationalFailure(error);
  }
}
