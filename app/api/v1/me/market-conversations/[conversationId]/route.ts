import { createMarketConversationService } from '../../../../../../lib/infrastructure/market-conversation-api';
import { operationalFailure, operationalSuccess, requireOperationalIdentity } from '../../../../../../lib/infrastructure/operational-api';

export const dynamic = 'force-dynamic';

function conversationId(request: Request): string {
  return decodeURIComponent(new URL(request.url).pathname.split('/').filter(Boolean).at(-1) ?? '');
}

export async function GET(request: Request) {
  try {
    const { database, principal } = await requireOperationalIdentity(request);
    return operationalSuccess(await (await createMarketConversationService(database)).read(principal, conversationId(request), new Date().toISOString()));
  } catch (error) {
    return operationalFailure(error);
  }
}
