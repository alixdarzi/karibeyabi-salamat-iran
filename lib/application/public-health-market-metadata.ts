import type { PublicHealthMarketListing } from '../contracts/public-health-market.js';

export type PublicHealthMarketShareMetadata = {
  title: string;
  description: string;
};

export function buildPublicHealthMarketShareMetadata(listing: PublicHealthMarketListing): PublicHealthMarketShareMetadata {
  const marketLabel = listing.kind === 'equipment' ? 'تجهیزات پزشکی' : 'فضای درمانی';
  return {
    title: `${listing.title} در ${listing.city}`,
    description: `${marketLabel} از ${listing.seller} در ${listing.city}، ${listing.district}. ${listing.condition} · ${listing.price}`,
  };
}
