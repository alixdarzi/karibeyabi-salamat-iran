import { MARKET_SCHEMA_STATEMENTS, PUBLIC_LISTING_COUNT_SEEDS } from '../../db/schema.js';
import { mapPublicHealthMarketRow, type PublicHealthMarketDatabaseRow } from '../application/public-health-market.js';
import { PUBLIC_HEALTH_MARKET_SEEDS, type PublicHealthMarketListing } from '../contracts/public-health-market.js';

export type PublicListingCountRow = {
  cityId: string;
  cityName: string;
  provinceName: string;
  latitude: number;
  longitude: number;
  jobs: number;
  equipment: number;
  spaces: number;
};

const initializedDatabases = new WeakMap<object, Promise<void>>();

const CITY_IDS: Readonly<Record<string, string>> = {
  'تهران': 'tehran',
  'کرج': 'karaj',
  'مشهد': 'mashhad',
  'رشت': 'rasht',
  'قزوین': 'qazvin',
};

function factValue(listing: PublicHealthMarketListing, ...labels: string[]): string | null {
  return listing.facts.find(([label]) => labels.includes(label))?.[1] ?? null;
}

function latinDigits(value: string): string {
  return value.replace(/[۰-۹]/g, (digit) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(digit)));
}

function numericFact(listing: PublicHealthMarketListing, ...labels: string[]): number | null {
  const raw = factValue(listing, ...labels);
  if (!raw) return null;
  const match = latinDigits(raw).match(/\d+(?:[.,]\d+)?/);
  return match ? Number(match[0].replace(',', '.')) : null;
}

async function seedPublicHealthMarket(database: D1Database): Promise<void> {
  const listingStatements = PUBLIC_HEALTH_MARKET_SEEDS.map((listing, index) => {
    const publishedAt = new Date(Date.UTC(2026, 7, 26, 12 - index)).toISOString();
    return database.prepare(
      `INSERT OR IGNORE INTO market_listings
        (id, kind, owner_user_id, title, category, seller_type, city_id, city_name, district, description,
         price_mode, price_text, status, show_approximate_location, public_latitude, public_longitude,
         created_at, updated_at, published_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).bind(
      listing.id,
      listing.kind === 'spaces' ? 'space' : 'equipment',
      `demo-owner-${listing.id}`,
      listing.title,
      listing.category,
      listing.seller,
      CITY_IDS[listing.city] ?? listing.city,
      listing.city,
      listing.district,
      listing.summary,
      listing.price.includes('توافقی') ? 'negotiable' : 'fixed',
      listing.price,
      listing.verified ? 'active_verified' : 'pending_review',
      listing.kind === 'spaces' && listing.latitude !== undefined && listing.longitude !== undefined ? 1 : 0,
      listing.latitude ?? null,
      listing.longitude ?? null,
      publishedAt,
      publishedAt,
      publishedAt,
    );
  });

  const detailStatements = PUBLIC_HEALTH_MARKET_SEEDS.map((listing) => {
    if (listing.kind === 'equipment') {
      const combined = factValue(listing, 'برند و مدل');
      const [combinedBrand, ...combinedModel] = combined?.split(' ') ?? [];
      return database.prepare(
        `INSERT OR IGNORE INTO market_equipment_details
          (listing_id, brand, model, item_condition, manufacture_year, service_status, warranty, documents_summary)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      ).bind(
        listing.id,
        factValue(listing, 'برند') ?? combinedBrand ?? 'اعلام نشده',
        factValue(listing, 'مدل') ?? (combinedModel.join(' ') || 'اعلام نشده'),
        listing.condition,
        numericFact(listing, 'سال ساخت', 'سال نصب'),
        factValue(listing, 'وضعیت سرویس', 'سرویس'),
        factValue(listing, 'گارانتی'),
        factValue(listing, 'مدارک', 'وضعیت ادعا'),
      );
    }
    return database.prepare(
      `INSERT OR IGNORE INTO market_space_details
        (listing_id, space_type, transfer_type, area_sqm, rooms, claimed_use, has_elevator, has_parking, accessible)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).bind(
      listing.id,
      listing.category,
      listing.condition,
      numericFact(listing, 'متراژ', 'متراژ اتاق') ?? 0,
      numericFact(listing, 'اتاق'),
      factValue(listing, 'کاربری', 'کاربری ادعاشده', 'مجوز ادعایی'),
      factValue(listing, 'آسانسور', 'طبقه')?.includes('دارد') || factValue(listing, 'طبقه')?.includes('آسانسور') ? 1 : 0,
      factValue(listing, 'پارکینگ') ? 1 : 0,
      factValue(listing, 'دسترسی')?.includes('ویلچر') ? 1 : 0,
    );
  });

  await database.batch([...listingStatements, ...detailStatements]);
}

export async function ensureMarketPersistence(database: D1Database): Promise<void> {
  const key = database as unknown as object;
  const current = initializedDatabases.get(key);
  if (current) return current;

  const initialization = (async () => {
    await database.batch(MARKET_SCHEMA_STATEMENTS.map((statement) => database.prepare(statement)));
    const now = new Date().toISOString();
    await database.batch(PUBLIC_LISTING_COUNT_SEEDS.map((seed) => database.prepare(
      `INSERT OR IGNORE INTO public_listing_count_snapshots
        (city_id, city_name, province_name, latitude, longitude, jobs_count, equipment_count, spaces_count, source, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'demo_seed', ?)`,
    ).bind(seed.cityId, seed.cityName, seed.provinceName, seed.latitude, seed.longitude, seed.jobs, seed.equipment, seed.spaces, now)));
    await seedPublicHealthMarket(database);
  })();

  initializedDatabases.set(key, initialization);
  try {
    await initialization;
  } catch (error) {
    initializedDatabases.delete(key);
    throw error;
  }
}

const PUBLIC_MARKET_SELECT = `SELECT
  l.id,
  l.kind,
  l.title,
  l.category,
  l.seller_type AS seller_name,
  l.city_name,
  l.district,
  l.description,
  l.price_text,
  l.status,
  l.show_approximate_location,
  l.public_latitude,
  l.public_longitude,
  l.published_at,
  e.brand,
  e.model,
  e.item_condition,
  e.service_status,
  e.warranty,
  e.documents_summary,
  s.space_type,
  s.transfer_type,
  s.area_sqm,
  s.rooms,
  s.claimed_use,
  s.has_elevator,
  s.has_parking,
  s.accessible
FROM market_listings l
LEFT JOIN market_equipment_details e ON e.listing_id = l.id
LEFT JOIN market_space_details s ON s.listing_id = l.id`;

export async function readPublicHealthMarketListings(database: D1Database, kind?: 'equipment' | 'space'): Promise<PublicHealthMarketListing[]> {
  const statement = kind
    ? database.prepare(`${PUBLIC_MARKET_SELECT}
       WHERE l.status IN ('active_verified', 'pending_review') AND l.kind = ?
       ORDER BY l.published_at DESC`).bind(kind)
    : database.prepare(`${PUBLIC_MARKET_SELECT}
       WHERE l.status IN ('active_verified', 'pending_review')
       ORDER BY l.published_at DESC`);
  const result = await statement.all<PublicHealthMarketDatabaseRow>();
  return (result.results ?? [])
    .map((row) => mapPublicHealthMarketRow(row))
    .filter((listing): listing is PublicHealthMarketListing => listing !== null);
}

export async function readPublicListingCounts(database: D1Database): Promise<{ source: 'demo_seed' | 'live'; counts: PublicListingCountRow[] }> {
  const result = await database.prepare(
    `SELECT city_id, city_name, province_name, latitude, longitude,
            jobs_count, equipment_count, spaces_count, source
     FROM public_listing_count_snapshots
     ORDER BY (jobs_count + equipment_count + spaces_count) DESC`,
  ).all<{
    city_id: string;
    city_name: string;
    province_name: string;
    latitude: number;
    longitude: number;
    jobs_count: number;
    equipment_count: number;
    spaces_count: number;
    source: 'demo_seed' | 'live';
  }>();

  const rows = result.results ?? [];
  return {
    source: rows.some((row) => row.source === 'live') ? 'live' : 'demo_seed',
    counts: rows.map((row) => ({
      cityId: row.city_id,
      cityName: row.city_name,
      provinceName: row.province_name,
      latitude: row.latitude,
      longitude: row.longitude,
      jobs: row.jobs_count,
      equipment: row.equipment_count,
      spaces: row.spaces_count,
    })),
  };
}
