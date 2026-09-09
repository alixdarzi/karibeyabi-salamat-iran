import { env } from 'cloudflare:workers';
import { PUBLIC_LISTING_COUNT_SEEDS } from '../../../../../db/schema';
import { ensureMarketPersistence, readPublicListingCounts } from '../../../../../lib/infrastructure/d1-market-store';

export const dynamic = 'force-dynamic';

function demoResponse(source: 'demo_seed' | 'demo_fallback') {
  return Response.json({ source, counts: PUBLIC_LISTING_COUNT_SEEDS }, {
    headers: { 'Cache-Control': 'no-store, max-age=0' },
  });
}

export async function GET() {
  const database = (env as unknown as { DB?: D1Database }).DB;
  if (!database) return demoResponse('demo_fallback');

  try {
    await ensureMarketPersistence(database);
    const data = await readPublicListingCounts(database);
    return Response.json(data, { headers: { 'Cache-Control': 'no-store, max-age=0' } });
  } catch {
    return demoResponse('demo_fallback');
  }
}
