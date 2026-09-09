import provinceSource from 'iran-cities-json/ostan.json' with { type: 'json' };
import citySource from 'iran-cities-json/shahr.json' with { type: 'json' };

export const ALL_IRAN_CITIES = 'همه شهرها';
export const IRAN_MAP_CENTER: readonly [number, number] = [32.4279, 53.688] as const;
export const POPULAR_IRAN_CITY_NAMES = [
  'تهران',
  'کرج',
  'مشهد',
  'اصفهان',
  'شیراز',
  'تبریز',
  'رشت',
  'اهواز',
  'قم',
  'قزوین',
  'ارومیه',
  'اردبیل',
  'ایلام',
  'بوشهر',
  'شهرکرد',
  'بیرجند',
  'بجنورد',
  'زنجان',
  'سمنان',
  'زاهدان',
  'سنندج',
  'کرمان',
  'یاسوج',
  'گرگان',
  'خرم‌آباد',
  'ساری',
  'اراک',
  'بندرعباس',
  'همدان',
  'یزد',
] as const;

type SourceProvince = { id: number; name: string };
type SourceCity = { id: number; name: string; ostan: number };

export type IranProvince = {
  id: string;
  numericId: number;
  name: string;
};

export type IranCity = {
  id: string;
  numericId: number;
  name: string;
  provinceId: string;
  provinceName: string;
};

const provinceNameCorrections: Readonly<Record<string, string>> = {
  'چهارمحال وبختیاری': 'چهارمحال و بختیاری',
  'سیستان وبلوچستان': 'سیستان و بلوچستان',
  'کهگیلویه وبویراحمد': 'کهگیلویه و بویراحمد',
};

const legacyCityIds: Readonly<Record<string, string>> = {
  'تهران': 'tehran',
  'کرج': 'karaj',
  'مشهد': 'mashhad',
  'رشت': 'rasht',
  'قزوین': 'qazvin',
  'شیراز': 'shiraz',
  'اصفهان': 'isfahan',
  'تبریز': 'tabriz',
  'اهواز': 'ahvaz',
  'قم': 'qom',
  'کرمانشاه': 'kermanshah',
};

const knownCityCenters: Readonly<Record<string, readonly [number, number]>> = {
  'تهران': [35.7219, 51.3347],
  'کرج': [35.8327, 50.9915],
  'مشهد': [36.2605, 59.6168],
  'رشت': [37.2808, 49.5832],
  'قزوین': [36.2688, 50.0041],
  'شیراز': [29.5918, 52.5837],
  'اصفهان': [32.6546, 51.668],
  'تبریز': [38.0800, 46.2919],
  'اهواز': [31.3183, 48.6706],
  'قم': [34.6416, 50.8746],
  'کرمانشاه': [34.3142, 47.065],
};

function normalizeLocationText(value: string): string {
  return value
    .trim()
    .replaceAll('ي', 'ی')
    .replaceAll('ك', 'ک')
    .replace(/[\u200c\s]+/g, ' ');
}

const popularCityRank = new Map<string, number>(POPULAR_IRAN_CITY_NAMES.map((name, index) => [name, index]));

function compareCitiesForSearch(left: IranCity, right: IranCity, query: string): number {
  const leftName = normalizeLocationText(left.name);
  const rightName = normalizeLocationText(right.name);
  const leftExact = leftName === query ? 0 : 1;
  const rightExact = rightName === query ? 0 : 1;
  if (leftExact !== rightExact) return leftExact - rightExact;

  const leftPrefix = leftName.startsWith(query) ? 0 : 1;
  const rightPrefix = rightName.startsWith(query) ? 0 : 1;
  if (leftPrefix !== rightPrefix) return leftPrefix - rightPrefix;

  const leftPopular = popularCityRank.get(left.name) ?? Number.MAX_SAFE_INTEGER;
  const rightPopular = popularCityRank.get(right.name) ?? Number.MAX_SAFE_INTEGER;
  if (leftPopular !== rightPopular) return leftPopular - rightPopular;

  return left.name.localeCompare(right.name, 'fa');
}

export const IRAN_PROVINCES: readonly IranProvince[] = (provinceSource as SourceProvince[]).map((province) => ({
  id: `ir-province-${province.id}`,
  numericId: province.id,
  name: provinceNameCorrections[province.name] ?? province.name,
}));

const provinceByNumericId = new Map(IRAN_PROVINCES.map((province) => [province.numericId, province]));

export const IRAN_CITIES: readonly IranCity[] = (citySource as SourceCity[]).flatMap((city) => {
  const province = provinceByNumericId.get(city.ostan);
  if (!province) return [];
  return [{
    id: legacyCityIds[city.name] ?? `ir-city-${city.id}`,
    numericId: city.id,
    name: normalizeLocationText(city.name),
    provinceId: province.id,
    provinceName: province.name,
  }];
});

const citiesByProvince = Map.groupBy(IRAN_CITIES, (city) => city.provinceId);
const citiesById = new Map(IRAN_CITIES.map((city) => [city.id, city]));
const citiesByName = Map.groupBy(IRAN_CITIES, (city) => normalizeLocationText(city.name));

export function getIranCitiesForProvince(provinceId: string): readonly IranCity[] {
  return citiesByProvince.get(provinceId) ?? [];
}

export function getPopularIranCities(provinceId?: string, limit = 8): readonly IranCity[] {
  const scopedCities = provinceId ? getIranCitiesForProvince(provinceId) : IRAN_CITIES;
  const scopedByName = new Map(scopedCities.map((city) => [city.name, city]));
  const popular = POPULAR_IRAN_CITY_NAMES.flatMap((name) => {
    const city = scopedByName.get(name);
    return city ? [city] : [];
  });
  const fallback = [...scopedCities]
    .filter((city) => !popularCityRank.has(city.name))
    .sort((left, right) => left.name.localeCompare(right.name, 'fa'));
  return [...popular, ...fallback].slice(0, limit);
}

export type IranCitySearchResult = {
  cities: readonly IranCity[];
  context: 'popular' | 'province' | 'city';
  provinceName?: string;
};

export function searchIranCities(query: string, options: { provinceId?: string; limit?: number } = {}): IranCitySearchResult {
  const normalizedQuery = normalizeLocationText(query).replace(/^استان\s+/, '');
  const limit = Math.max(1, options.limit ?? 7);
  const scopedCities = options.provinceId ? getIranCitiesForProvince(options.provinceId) : IRAN_CITIES;

  if (!normalizedQuery) {
    return { cities: getPopularIranCities(options.provinceId, limit), context: 'popular' };
  }

  if (!options.provinceId) {
    const province = IRAN_PROVINCES.find((item) => normalizeLocationText(item.name) === normalizedQuery);
    if (province) {
      return {
        cities: getPopularIranCities(province.id, limit),
        context: 'province',
        provinceName: province.name,
      };
    }
  }

  return {
    cities: [...scopedCities]
      .filter((city) => normalizeLocationText(city.name).includes(normalizedQuery))
      .sort((left, right) => compareCitiesForSearch(left, right, normalizedQuery))
      .slice(0, limit),
    context: 'city',
  };
}

export function matchesIranLocationSelection(cityName: string, selection: string): boolean {
  const normalizedSelection = normalizeLocationText(selection);
  if (!normalizedSelection || normalizedSelection === ALL_IRAN_CITIES) return true;
  const provinceName = normalizedSelection.replace(/^استان\s+/, '');
  if (normalizedSelection.startsWith('استان ')) {
    return findIranCityByName(cityName)?.provinceName === provinceName;
  }
  return normalizeLocationText(cityName) === normalizedSelection;
}

export function findIranCityById(cityId: string): IranCity | undefined {
  return citiesById.get(cityId);
}

export function findIranCityByName(cityName: string, provinceId?: string): IranCity | undefined {
  const matches = citiesByName.get(normalizeLocationText(cityName)) ?? [];
  return provinceId ? matches.find((city) => city.provinceId === provinceId) : matches[0];
}

export function inferIranProvinceId(cityName: string): string {
  return findIranCityByName(cityName)?.provinceId ?? '';
}

export function isKnownIranCityPair(cityId: string, cityName: string): boolean {
  return findIranCityById(cityId)?.name === normalizeLocationText(cityName);
}

export function getIranCityCenter(cityName: string): readonly [number, number] {
  return knownCityCenters[normalizeLocationText(cityName)] ?? IRAN_MAP_CENTER;
}

export function hasKnownIranCityCenter(cityName: string): boolean {
  return Boolean(knownCityCenters[normalizeLocationText(cityName)]);
}
