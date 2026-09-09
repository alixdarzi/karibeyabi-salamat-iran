import { env } from 'cloudflare:workers';
import { PUBLIC_JOB_SEEDS, type PublicJob } from '../contracts/public-jobs.js';
import { ensureJobPersistence, readPublicJobs } from './d1-job-store.js';

export type PublicJobSourceResult = {
  source: 'persistent' | 'demo_fallback';
  jobs: PublicJob[];
};

export async function loadPublicJobs(): Promise<PublicJobSourceResult> {
  const database = (env as unknown as { DB?: D1Database }).DB;
  if (database) {
    try {
      await ensureJobPersistence(database);
      return { source: 'persistent', jobs: await readPublicJobs(database) };
    } catch {
      // The public preview remains readable while durable storage is unavailable.
    }
  }
  return { source: 'demo_fallback', jobs: [...PUBLIC_JOB_SEEDS] };
}

export async function loadPublicJob(jobId: string): Promise<{ source: PublicJobSourceResult['source']; job: PublicJob } | null> {
  const result = await loadPublicJobs();
  const job = result.jobs.find((item) => item.id === jobId);
  return job ? { source: result.source, job } : null;
}
