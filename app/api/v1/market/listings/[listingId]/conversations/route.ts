import { createMarketConversationService } from '../../../../../../../lib/infrastructure/market-conversation-api';
import { operationalFailure, operationalSuccess, requireOperationalIdentity } from '../../../../../../../lib/infrastructure/operational-api';

export const dynamic = 'force-dynamic';

function listingId(request: Request): string {
  const parts = new URL(request.url).pathname.split('/').filter(Boolean);
  return decodeURIComponent(parts.at(-2) ?? '');
}

export async function POST(request: Request) {
  try {
    const { database, principal } = await requireOperationalIdentity(request);
    return operationalSuccess(await (await createMarketConversationService(database)).start(principal, listingId(request), new Date().toISOString()), 201);
  } catch (error) {
    return operationalFailure(error);
  }
}
