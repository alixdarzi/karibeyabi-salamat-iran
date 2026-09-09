import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { buildPublicHealthMarketShareMetadata } from '../../../lib/application/public-health-market-metadata';
import { loadPublicHealthMarketListing } from '../../../lib/infrastructure/public-health-market-source';
import StandaloneMarketListing from './market-listing-client';

export const dynamic = 'force-dynamic';

type MarketListingPageProps = { params: Promise<{ listingId: string }> };

export async function generateMetadata({ params }: MarketListingPageProps): Promise<Metadata> {
  const { listingId } = await params;
  const result = await loadPublicHealthMarketListing(decodeURIComponent(listingId));
  if (!result) {
    return {
      title: 'آگهی بازار سلامت پیدا نشد',
      description: 'این آگهی تجهیزات یا فضای درمانی در دسترس نیست.',
      robots: { index: false, follow: false },
      openGraph: { images: [] },
      twitter: { images: [] },
    };
  }
  const metadata = buildPublicHealthMarketShareMetadata(result.listing);
  return {
    ...metadata,
    robots: { index: false, follow: false },
    openGraph: { title: metadata.title, description: metadata.description, type: 'article', images: [] },
    twitter: { card: 'summary', title: metadata.title, description: metadata.description, images: [] },
  };
}

export default async function MarketListingPage({ params }: MarketListingPageProps) {
  const { listingId } = await params;
  const result = await loadPublicHealthMarketListing(decodeURIComponent(listingId));
  if (!result) notFound();
  return <StandaloneMarketListing listing={result.listing} source={result.source} />;
}
