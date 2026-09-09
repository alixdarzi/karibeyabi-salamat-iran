export type AggregateListingInput = {
  kind: 'job' | 'equipment' | 'space';
  status: 'active' | 'pending' | 'removed';
  cityId: string;
  cityName: string;
  district?: string;
  showApproximateLocation: boolean;
};

export type CityAggregateCount = {
  cityId: string;
  cityName: string;
  jobs: number;
  equipment: number;
  spaces: number;
  districts: Array<{ district: string; jobs: number; equipment: number; spaces: number }>;
};

function emptyCounts() {
  return { jobs: 0, equipment: 0, spaces: 0 };
}

function increment(counts: { jobs: number; equipment: number; spaces: number }, kind: AggregateListingInput['kind']) {
  if (kind === 'job') counts.jobs += 1;
  else if (kind === 'equipment') counts.equipment += 1;
  else counts.spaces += 1;
}

export function aggregatePublicListings(listings: readonly AggregateListingInput[]): CityAggregateCount[] {
  const cities = new Map<string, { cityName: string; counts: ReturnType<typeof emptyCounts>; districts: Map<string, ReturnType<typeof emptyCounts>> }>();

  listings.forEach((listing) => {
    if (listing.status !== 'active') return;
    const city = cities.get(listing.cityId) ?? { cityName: listing.cityName, counts: emptyCounts(), districts: new Map() };
    increment(city.counts, listing.kind);

    if (listing.showApproximateLocation && listing.district?.trim()) {
      const districtName = listing.district.trim();
      const district = city.districts.get(districtName) ?? emptyCounts();
      increment(district, listing.kind);
      city.districts.set(districtName, district);
    }
    cities.set(listing.cityId, city);
  });

  return [...cities.entries()].map(([cityId, city]) => ({
    cityId,
    cityName: city.cityName,
    ...city.counts,
    districts: [...city.districts.entries()].map(([district, counts]) => ({ district, ...counts })),
  })).sort((left, right) => (right.jobs + right.equipment + right.spaces) - (left.jobs + left.equipment + left.spaces));
}
