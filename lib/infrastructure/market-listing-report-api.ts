import { MarketListingReportService } from '../application/market-listing-report-service.js';
import { D1MarketListingReportStore, ensureMarketListingReportPersistence } from './d1-market-listing-report-store.js';

export async function createMarketListingReportService(database: D1Database): Promise<MarketListingReportService> {
  await ensureMarketListingReportPersistence(database);
  return new MarketListingReportService({ repository: new D1MarketListingReportStore(database), ids: { create: () => crypto.randomUUID() } });
}
