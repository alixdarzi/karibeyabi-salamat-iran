import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { buildPublicJobShareMetadata } from '../../../lib/application/public-job-metadata';
import { loadPublicJob } from '../../../lib/infrastructure/public-job-source';
import StandaloneJobDetail from './job-detail-client';

export const dynamic = 'force-dynamic';

type JobPageProps = { params: Promise<{ jobId: string }> };

export async function generateMetadata({ params }: JobPageProps): Promise<Metadata> {
  const { jobId } = await params;
  const result = await loadPublicJob(decodeURIComponent(jobId));
  if (!result) {
    return {
      title: 'فرصت شغلی پیدا نشد',
      description: 'این فرصت شغلی در دسترس نیست.',
      robots: { index: false, follow: false },
      openGraph: { images: [] },
      twitter: { images: [] },
    };
  }
  const metadata = buildPublicJobShareMetadata(result.job);
  return {
    ...metadata,
    robots: { index: false, follow: false },
    openGraph: { title: metadata.title, description: metadata.description, type: 'article', images: [] },
    twitter: { card: 'summary', title: metadata.title, description: metadata.description, images: [] },
  };
}

export default async function JobPage({ params }: JobPageProps) {
  const { jobId } = await params;
  const result = await loadPublicJob(decodeURIComponent(jobId));
  if (!result) notFound();
  return <StandaloneJobDetail job={result.job} source={result.source} />;
}
