import type { PublicJob } from '../../../../lib/contracts/public-jobs';
import { loadPublicJobs } from '../../../../lib/infrastructure/public-job-source';
import { matchesIranLocationSelection } from '../../../../lib/reference/iran-locations';

export const dynamic = 'force-dynamic';

function normalize(value: string): string {
  return value.trim().toLocaleLowerCase('fa').replaceAll('ي', 'ی').replaceAll('ك', 'ک').replace(/[\u200c\s]+/g, ' ');
}

function filterJobs(jobs: readonly PublicJob[], request: Request): PublicJob[] {
  const search = new URL(request.url).searchParams;
  const query = normalize(search.get('q') ?? '');
  const city = search.get('city')?.trim() ?? '';
  const category = search.get('category')?.trim() ?? '';
  return jobs.filter((job) => {
    const matchesQuery = !query || normalize(`${job.title} ${job.category} ${job.employer}`).includes(query);
    const matchesCity = matchesIranLocationSelection(job.city, city);
    const matchesCategory = !category || job.category === category;
    return matchesQuery && matchesCity && matchesCategory;
  });
}

export async function GET(request: Request) {
  const result = await loadPublicJobs();
  return Response.json({ source: result.source, jobs: filterJobs(result.jobs, request) }, {
    headers: { 'Cache-Control': 'no-store, max-age=0' },
  });
}
