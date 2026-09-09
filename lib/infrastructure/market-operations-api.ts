import { MarketOperationsService } from '../application/market-operations-service.js';
import { D1MarketOperationsStore, ensureMarketOperationsPersistence } from './d1-market-operations-store.js';

export async function createMarketOperationsService(database: D1Database): Promise<MarketOperationsService> {
  await ensureMarketOperationsPersistence(database);
  return new MarketOperationsService({
    repository: new D1MarketOperationsStore(database),
    ids: { create: () => crypto.randomUUID() },
  });
}
