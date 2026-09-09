import { env } from 'cloudflare:workers';
import { PUBLIC_HEALTH_MARKET_SEEDS, type PublicHealthMarketKind } from '../../../../../lib/contracts/public-health-market';
import { ensureMarketPersistence, readPublicHealthMarketListings } from '../../../../../lib/infrastructure/d1-market-store';

export const dynamic = 'force-dynamic';

function normalizeKind(value: string | null): PublicHealthMarketKind | null {
  if (value === null) return null;
  return value === 'equipment' || value === 'spaces' ? value : null;
}

export async function GET(request: Request) {
  const requestedKind = new URL(request.url).searchParams.get('kind');
  const kind = normalizeKind(requestedKind);
  if (requestedKind !== null && kind === null) {
    return Response.json({ error: 'نوع بازار نامعتبر است.' }, { status: 400 });
  }

  const fallbackListings = kind
    ? PUBLIC_HEALTH_MARKET_SEEDS.filter((listing) => listing.kind === kind)
    : PUBLIC_HEALTH_MARKET_SEEDS;
  const database = (env as unknown as { DB?: D1Database }).DB;
  if (!database) {
    return Response.json({ source: 'demo_fallback', listings: fallbackListings }, {
      headers: { 'Cache-Control': 'no-store, max-age=0' },
    });
  }

  try {
    await ensureMarketPersistence(database);
    const listings = await readPublicHealthMarketListings(database, kind === 'spaces' ? 'space' : kind ?? undefined);
    return Response.json({ source: 'persistent', listings }, {
      headers: { 'Cache-Control': 'no-store, max-age=0' },
    });
  } catch {
    return Response.json({ source: 'demo_fallback', listings: fallbackListings }, {
      headers: { 'Cache-Control': 'no-store, max-age=0' },
    });
  }
}
