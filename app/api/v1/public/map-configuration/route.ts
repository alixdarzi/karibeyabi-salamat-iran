import { env } from 'cloudflare:workers';
import { createMapProviderRuntime, type MapProviderEnvironment } from '../../../../../lib/infrastructure/map-provider';

export const dynamic = 'force-dynamic';

export async function GET() {
  const runtime = createMapProviderRuntime(env as unknown as MapProviderEnvironment);
  return Response.json(runtime.publicConfiguration, {
    headers: {
      'Cache-Control': runtime.configured ? 'public, max-age=300, s-maxage=300' : 'no-store, max-age=0',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}
