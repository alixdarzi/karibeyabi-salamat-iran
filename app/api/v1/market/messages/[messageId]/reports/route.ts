import type { CreateMarketMessageReportBody } from '../../../../../../../lib/contracts/market-conversations';
import { createMarketConversationService } from '../../../../../../../lib/infrastructure/market-conversation-api';
import { operationalFailure, operationalSuccess, readOperationalJson, requireOperationalIdentity } from '../../../../../../../lib/infrastructure/operational-api';

export const dynamic = 'force-dynamic';

function messageId(request: Request): string {
  const parts = new URL(request.url).pathname.split('/').filter(Boolean);
  return decodeURIComponent(parts.at(-2) ?? '');
}

export async function POST(request: Request) {
  try {
    const { database, principal } = await requireOperationalIdentity(request);
    const body = await readOperationalJson<CreateMarketMessageReportBody>(request, 8 * 1024);
    return operationalSuccess(await (await createMarketConversationService(database)).reportMessage(principal, messageId(request), body, new Date().toISOString()), 201);
  } catch (error) {
    return operationalFailure(error);
  }
}
