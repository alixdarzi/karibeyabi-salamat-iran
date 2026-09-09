import type { ReviewAdminCredentialBody } from '../../../../../../../lib/contracts/credentials';
import { createCredentialService, credentialIdFromRequest } from '../../../../../../../lib/infrastructure/credential-file-api';
import { operationalFailure, operationalSuccess, readOperationalJson, requireOperationalIdentity } from '../../../../../../../lib/infrastructure/operational-api';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  try {
    const { database, principal } = await requireOperationalIdentity(request);
    const body = await readOperationalJson<ReviewAdminCredentialBody>(request, 4096);
    return operationalSuccess(await (await createCredentialService(database)).reviewAdmin(
      principal,
      credentialIdFromRequest(request),
      body,
      new Date().toISOString(),
    ));
  } catch (error) {
    return operationalFailure(error);
  }
}
