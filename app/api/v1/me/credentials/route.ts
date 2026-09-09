import type { CreateCandidateCredentialBody } from '../../../../../lib/contracts/credentials';
import { createCredentialService } from '../../../../../lib/infrastructure/credential-file-api';
import { operationalFailure, operationalSuccess, readOperationalJson, requireOperationalIdentity } from '../../../../../lib/infrastructure/operational-api';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const { database, principal } = await requireOperationalIdentity(request);
    return operationalSuccess(await (await createCredentialService(database)).listCandidate(principal));
  } catch (error) {
    return operationalFailure(error);
  }
}

export async function POST(request: Request) {
  try {
    const { database, principal } = await requireOperationalIdentity(request);
    const body = await readOperationalJson<CreateCandidateCredentialBody>(request, 8192);
    const data = await (await createCredentialService(database)).createCandidate(
      principal,
      body,
      new Date().toISOString(),
    );
    return operationalSuccess(data, 201);
  } catch (error) {
    return operationalFailure(error);
  }
}
