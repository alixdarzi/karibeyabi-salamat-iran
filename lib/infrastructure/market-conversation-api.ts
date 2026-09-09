import { MarketConversationService } from '../application/market-conversation-service.js';
import { D1MarketConversationStore, ensureMarketConversationPersistence } from './d1-market-conversation-store.js';

export async function createMarketConversationService(database: D1Database): Promise<MarketConversationService> {
  await ensureMarketConversationPersistence(database);
  return new MarketConversationService({ repository: new D1MarketConversationStore(database), ids: { create: () => crypto.randomUUID() } });
}
