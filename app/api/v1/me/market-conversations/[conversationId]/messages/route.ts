import { createMarketConversationService } from '../../../../../../../lib/infrastructure/market-conversation-api';
import { operationalFailure, operationalSuccess, readOperationalJson, requireOperationalIdentity } from '../../../../../../../lib/infrastructure/operational-api';

export const dynamic = 'force-dynamic';

function conversationId(request: Request): string {
  const parts = new URL(request.url).pathname.split('/').filter(Boolean);
  return decodeURIComponent(parts.at(-2) ?? '');
}

export async function POST(request: Request) {
  try {
    const { database, principal } = await requireOperationalIdentity(request);
    const body = await readOperationalJson<{ body?: unknown }>(request, 8 * 1024);
    return operationalSuccess(await (await createMarketConversationService(database)).send(principal, conversationId(request), body.body, new Date().toISOString()), 201);
  } catch (error) {
    return operationalFailure(error);
  }
}
