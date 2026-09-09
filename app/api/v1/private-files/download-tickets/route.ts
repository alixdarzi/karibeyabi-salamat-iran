import type { CreatePrivateDownloadTicketBody } from '../../../../../lib/contracts/credentials';
import { createPrivateDownloadService } from '../../../../../lib/infrastructure/credential-file-api';
import { operationalFailure, operationalSuccess, readOperationalJson, requireOperationalIdentity } from '../../../../../lib/infrastructure/operational-api';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  try {
    const { database, principal } = await requireOperationalIdentity(request);
    const body = await readOperationalJson<CreatePrivateDownloadTicketBody>(request, 2048);
    return operationalSuccess(await (await createPrivateDownloadService(database)).createTicket(
      principal,
      body,
      new Date().toISOString(),
    ), 201);
  } catch (error) {
    return operationalFailure(error);
  }
}
