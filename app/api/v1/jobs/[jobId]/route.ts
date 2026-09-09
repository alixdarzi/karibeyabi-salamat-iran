import { loadPublicJob } from '../../../../../lib/infrastructure/public-job-source';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const jobId = decodeURIComponent(new URL(request.url).pathname.split('/').filter(Boolean).pop() ?? '');
  const result = await loadPublicJob(jobId);
  if (!result) return Response.json({ error: 'فرصت شغلی پیدا نشد.' }, { status: 404 });
  return Response.json(result, { headers: { 'Cache-Control': 'no-store, max-age=0' } });
}
