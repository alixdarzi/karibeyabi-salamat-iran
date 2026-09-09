import type { CreateUploadTicketBody } from '../../../../../lib/contracts/api-v1';
import { createResumeUploadService } from '../../../../../lib/infrastructure/resume-upload-api';
import { operationalFailure, operationalSuccess, readOperationalJson, requireOperationalIdentity } from '../../../../../lib/infrastructure/operational-api';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  try {
    const { database, principal } = await requireOperationalIdentity(request);
    const body = await readOperationalJson<CreateUploadTicketBody>(request);
    const ticket = await createResumeUploadService(database).createTicket(principal, body, new Date().toISOString());
    return operationalSuccess(ticket, 201);
  } catch (error) {
    return operationalFailure(error);
  }
}
