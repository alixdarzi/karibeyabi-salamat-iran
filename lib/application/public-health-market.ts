import type { PublicHealthMarketListing } from '../contracts/public-health-market.js';

export type PublicHealthMarketDatabaseRow = {
  id: string;
  kind: 'equipment' | 'space';
  title: string;
  category: string;
  seller_name: string;
  city_name: string;
  district: string | null;
  description: string;
  price_text: string | null;
  status: string;
  show_approximate_location: number;
  public_latitude: number | null;
  public_longitude: number | null;
  published_at: string | null;
  brand: string | null;
  model: string | null;
  item_condition: string | null;
  service_status: string | null;
  warranty: string | null;
  documents_summary: string | null;
  space_type: string | null;
  transfer_type: string | null;
  area_sqm: number | null;
  rooms: number | null;
  claimed_use: string | null;
  has_elevator: number | null;
  has_parking: number | null;
  accessible: number | null;
};

export function isPublicHealthMarketStatus(status: string): boolean {
  return status === 'active_verified' || status === 'pending_review';
}

function glyphFor(row: PublicHealthMarketDatabaseRow): string {
  if (row.kind === 'space') {
    if (row.category.includes('آزمایشگاه')) return 'LAB';
    if (row.category.includes('دندان')) return 'DENT';
    if (row.category.includes('توان')) return 'REHAB';
    if (row.category.includes('دارو')) return 'PH';
    return 'ROOM';
  }
  if (row.title.includes('سونوگرافی')) return 'US';
  if (row.title.includes('مانیتور')) return 'ECG';
  if (row.category.includes('دندان')) return 'DEN';
  if (row.category.includes('آزمایشگاه')) return 'LAB';
  if (row.category.includes('توان')) return 'PT';
  return 'MED';
}

function newestWithinDays(publishedAt: string | null, now: Date, days: number): boolean {
  if (!publishedAt) return false;
  const timestamp = Date.parse(publishedAt);
  if (!Number.isFinite(timestamp)) return false;
  const age = now.getTime() - timestamp;
  return age >= 0 && age <= days * 86_400_000;
}

function equipmentFacts(row: PublicHealthMarketDatabaseRow): [string, string][] {
  const facts: [string, string][] = [
    ['برند', row.brand || 'اعلام نشده'],
    ['مدل', row.model || 'اعلام نشده'],
    ['وضعیت', row.item_condition || 'اعلام نشده'],
  ];
  if (row.service_status) facts.push(['سرویس', row.service_status]);
  else if (row.warranty) facts.push(['گارانتی', row.warranty]);
  else if (row.documents_summary) facts.push(['مدارک', row.documents_summary]);
  return facts;
}

function spaceFacts(row: PublicHealthMarketDatabaseRow): [string, string][] {
  const facts: [string, string][] = [
    ['نوع فضا', row.space_type || row.category],
    ['نوع واگذاری', row.transfer_type || 'توافقی'],
    ['متراژ', row.area_sqm ? `${row.area_sqm.toLocaleString('fa-IR')} متر` : 'اعلام نشده'],
  ];
  if (row.rooms) facts.push(['تعداد فضا', `${row.rooms.toLocaleString('fa-IR')} اتاق`]);
  else if (row.claimed_use) facts.push(['کاربری ادعاشده', row.claimed_use]);
  else if (row.accessible) facts.push(['دسترسی', 'مناسب تردد ویلچر']);
  return facts;
}

export function mapPublicHealthMarketRow(row: PublicHealthMarketDatabaseRow, now = new Date()): PublicHealthMarketListing | null {
  if (!isPublicHealthMarketStatus(row.status)) return null;
  const showMap = row.kind === 'space' && row.show_approximate_location === 1 && row.public_latitude !== null && row.public_longitude !== null;
  return {
    id: row.id,
    kind: row.kind === 'space' ? 'spaces' : 'equipment',
    title: row.title,
    category: row.category,
    seller: row.seller_name,
    city: row.city_name,
    district: row.district || 'محدوده اعلام نشده',
    condition: row.kind === 'space' ? row.transfer_type || 'توافقی' : row.item_condition || 'اعلام نشده',
    price: row.price_text || 'قیمت توافقی',
    verified: row.status === 'active_verified',
    fresh: newestWithinDays(row.published_at, now, 14),
    glyph: glyphFor(row),
    summary: row.description,
    facts: row.kind === 'space' ? spaceFacts(row) : equipmentFacts(row),
    ...(showMap ? { latitude: row.public_latitude as number, longitude: row.public_longitude as number } : {}),
  };
}
