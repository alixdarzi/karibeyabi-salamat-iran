import { clearSessionCookie } from '../../../../../lib/domain/auth';
import { D1SessionPrincipalStore } from '../../../../../lib/infrastructure/d1-session-principal-store';
import { operationalFailure, operationalSuccess, requireOperationalIdentity } from '../../../../../lib/infrastructure/operational-api';

export const dynamic = 'force-dynamic';

export async function DELETE(request: Request) {
  try {
    const { database, sessionId } = await requireOperationalIdentity(request);
    await new D1SessionPrincipalStore(database).revokeSession(sessionId, new Date().toISOString());
    const response = operationalSuccess({ signedOut: true });
    response.headers.append('Set-Cookie', clearSessionCookie());
    return response;
  } catch (error) {
    const response = operationalFailure(error);
    response.headers.append('Set-Cookie', clearSessionCookie());
    return response;
  }
}
