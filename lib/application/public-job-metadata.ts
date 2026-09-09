import type { PublicJob } from '../contracts/public-jobs.js';

export type PublicJobShareMetadata = {
  title: string;
  description: string;
};

export function buildPublicJobShareMetadata(job: PublicJob): PublicJobShareMetadata {
  return {
    title: `${job.title} در ${job.city}`,
    description: `${job.employer} در ${job.city}، ${job.district} برای موقعیت ${job.title} نیرو می‌پذیرد. ${job.schedule} · ${job.salary}`,
  };
}
