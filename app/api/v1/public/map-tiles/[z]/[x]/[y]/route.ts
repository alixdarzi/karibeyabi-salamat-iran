import { env } from 'cloudflare:workers';
import { buildMapirTileRequest, createMapProviderRuntime, isValidIranMapTile, type MapProviderEnvironment } from '../../../../../../../../lib/infrastructure/map-provider';

export const dynamic = 'force-dynamic';

type RouteContext = { params: Promise<{ z: string; x: string; y: string }> };

export async function GET(_request: Request, context: RouteContext) {
  const { z: rawZ, x: rawX, y: rawY } = await context.params;
  const z = Number(rawZ);
  const x = Number(rawX);
  const y = Number(rawY);
  if (!isValidIranMapTile(z, x, y)) {
    return Response.json({ error: { code: 'invalid_map_tile', message: 'کاشی نقشه خارج از محدوده مجاز ایران است.' } }, {
      status: 400,
      headers: { 'Cache-Control': 'no-store' },
    });
  }

  const runtime = createMapProviderRuntime(env as unknown as MapProviderEnvironment);
  if (!runtime.configured || runtime.providerName !== 'mapir' || !runtime.apiKey) {
    return Response.json({ error: { code: 'map_provider_unavailable', message: 'ارائه‌دهنده نقشه عملیاتی فعال نیست.' } }, {
      status: 503,
      headers: { 'Cache-Control': 'no-store', 'Retry-After': '300' },
    });
  }

  try {
    const upstream = await fetch(buildMapirTileRequest(z, x, y), {
      headers: { Accept: 'image/png,image/*;q=0.8', 'x-api-key': runtime.apiKey },
      redirect: 'error',
    });
    const contentType = upstream.headers.get('content-type')?.toLowerCase() ?? '';
    const contentLength = Number(upstream.headers.get('content-length') ?? '0');
    if (!upstream.ok || !contentType.startsWith('image/') || (Number.isFinite(contentLength) && contentLength > 2_000_000)) {
      return Response.json({ error: { code: 'map_provider_invalid_response', message: 'پاسخ ارائه‌دهنده نقشه معتبر نبود.' } }, {
        status: 502,
        headers: { 'Cache-Control': 'no-store' },
      });
    }
    return new Response(upstream.body, {
      status: 200,
      headers: {
        'Content-Type': contentType,
        'Cache-Control': 'public, max-age=86400, s-maxage=604800, stale-while-revalidate=86400',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch {
    return Response.json({ error: { code: 'map_provider_unavailable', message: 'دریافت نقشه موقتاً ممکن نیست.' } }, {
      status: 503,
      headers: { 'Cache-Control': 'no-store', 'Retry-After': '60' },
    });
  }
}
