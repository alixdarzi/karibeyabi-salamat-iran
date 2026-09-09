import { env } from 'cloudflare:workers';
import { PUBLIC_HEALTH_MARKET_SEEDS, type PublicHealthMarketListing } from '../contracts/public-health-market.js';
import { ensureMarketPersistence, readPublicHealthMarketListings } from './d1-market-store.js';

export type PublicHealthMarketSourceResult = {
  source: 'persistent' | 'demo_fallback';
  listings: PublicHealthMarketListing[];
};

export async function loadPublicHealthMarketListings(): Promise<PublicHealthMarketSourceResult> {
  const database = (env as unknown as { DB?: D1Database }).DB;
  if (database) {
    try {
      await ensureMarketPersistence(database);
      return { source: 'persistent', listings: await readPublicHealthMarketListings(database) };
    } catch {
      // The public page stays readable if durable storage is temporarily unavailable.
    }
  }
  return { source: 'demo_fallback', listings: [...PUBLIC_HEALTH_MARKET_SEEDS] };
}

export async function loadPublicHealthMarketListing(listingId: string): Promise<{ source: PublicHealthMarketSourceResult['source']; listing: PublicHealthMarketListing } | null> {
  const result = await loadPublicHealthMarketListings();
  const listing = result.listings.find((item) => item.id === listingId);
  return listing ? { source: result.source, listing } : null;
}
