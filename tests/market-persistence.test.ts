import assert from 'node:assert/strict';
import test from 'node:test';
import { mapPublicHealthMarketRow, type PublicHealthMarketDatabaseRow } from '../lib/application/public-health-market.js';
import { buildPublicHealthMarketShareMetadata } from '../lib/application/public-health-market-metadata.js';
import { aggregatePublicListings } from '../lib/application/public-listing-aggregation.js';
import { PUBLIC_HEALTH_MARKET_SEEDS } from '../lib/contracts/public-health-market.js';
import { validatePrivateMarketFile } from '../lib/infrastructure/r2-market-file-store.js';

const publicRow: PublicHealthMarketDatabaseRow = {
  id: 'space-1', kind: 'space', title: 'اتاق درمانی', category: 'اتاق مطب', seller_name: 'مرکز نمونه',
  city_name: 'تهران', district: 'ونک', description: 'فضای نمونه', price_text: 'توافقی', status: 'active_verified',
  show_approximate_location: 1, public_latitude: 35.72, public_longitude: 51.41, published_at: '2026-08-26T12:00:00.000Z',
  brand: null, model: null, item_condition: null, service_status: null, warranty: null, documents_summary: null,
  space_type: 'اتاق مطب', transfer_type: 'اشتراک فضا', area_sqm: 18, rooms: 1, claimed_use: 'درمانی',
  has_elevator: 1, has_parking: 0, accessible: 0,
};

test('public aggregation counts only active listings', () => {
  const result = aggregatePublicListings([
    { kind: 'job', status: 'active', cityId: 'tehran', cityName: 'تهران', showApproximateLocation: false },
    { kind: 'equipment', status: 'pending', cityId: 'tehran', cityName: 'تهران', showApproximateLocation: false },
    { kind: 'space', status: 'removed', cityId: 'tehran', cityName: 'تهران', showApproximateLocation: false },
  ]);
  assert.deepEqual(result, [{ cityId: 'tehran', cityName: 'تهران', jobs: 1, equipment: 0, spaces: 0, districts: [] }]);
});

test('city count does not reveal a private district', () => {
  const [tehran] = aggregatePublicListings([
    { kind: 'space', status: 'active', cityId: 'tehran', cityName: 'تهران', district: 'ونک', showApproximateLocation: false },
  ]);
  assert.equal(tehran.spaces, 1);
  assert.deepEqual(tehran.districts, []);
});

test('district aggregation requires an approved approximate location', () => {
  const [tehran] = aggregatePublicListings([
    { kind: 'job', status: 'active', cityId: 'tehran', cityName: 'تهران', district: 'ونک', showApproximateLocation: true },
    { kind: 'equipment', status: 'active', cityId: 'tehran', cityName: 'تهران', district: 'ونک', showApproximateLocation: true },
    { kind: 'space', status: 'active', cityId: 'tehran', cityName: 'تهران', district: 'یوسف‌آباد', showApproximateLocation: true },
  ]);
  assert.deepEqual(tehran.districts, [
    { district: 'ونک', jobs: 1, equipment: 1, spaces: 0 },
    { district: 'یوسف‌آباد', jobs: 0, equipment: 0, spaces: 1 },
  ]);
});

test('market image policy accepts safe images and rejects executable content', () => {
  const base = {
    listingId: 'listing-1', ownerUserId: 'user-1', fileId: 'file-1', filename: 'device.webp',
    contentType: 'image/webp', sizeBytes: 1024, sha256: 'a'.repeat(64), purpose: 'market_listing_image' as const,
  };
  assert.doesNotThrow(() => validatePrivateMarketFile(base));
  assert.throws(() => validatePrivateMarketFile({ ...base, filename: 'device.exe', contentType: 'application/octet-stream' }), /نوع فایل/);
});

test('market private file policy enforces size and fingerprint', () => {
  const base = {
    listingId: 'listing-1', ownerUserId: 'user-1', fileId: 'file-2', filename: 'ownership.pdf',
    contentType: 'application/pdf', sizeBytes: 1024, sha256: 'b'.repeat(64), purpose: 'market_listing_document' as const,
  };
  assert.doesNotThrow(() => validatePrivateMarketFile(base));
  assert.throws(() => validatePrivateMarketFile({ ...base, sizeBytes: 11 * 1024 * 1024 }), /حجم فایل/);
  assert.throws(() => validatePrivateMarketFile({ ...base, sha256: 'short' }), /اثر انگشت/);
});

test('public market mapping exposes only approved approximate map coordinates', () => {
  const visible = mapPublicHealthMarketRow(publicRow, new Date('2026-08-27T00:00:00.000Z'));
  assert.equal(visible?.kind, 'spaces');
  assert.equal(visible?.verified, true);
  assert.equal(visible?.latitude, 35.72);

  const hidden = mapPublicHealthMarketRow({ ...publicRow, show_approximate_location: 0 });
  assert.equal(hidden?.latitude, undefined);
  assert.equal(hidden?.longitude, undefined);
});

test('public market mapping includes pending review but excludes removed listings', () => {
  assert.equal(mapPublicHealthMarketRow({ ...publicRow, status: 'pending_review' })?.verified, false);
  assert.equal(mapPublicHealthMarketRow({ ...publicRow, status: 'removed' }), null);
});

test('public market mapping keeps structured space facts', () => {
  const listing = mapPublicHealthMarketRow(publicRow);
  assert.deepEqual(listing?.facts.slice(0, 3), [
    ['نوع فضا', 'اتاق مطب'],
    ['نوع واگذاری', 'اشتراک فضا'],
    ['متراژ', '۱۸ متر'],
  ]);
});

test('share metadata is specific to the selected market listing', () => {
  const metadata = buildPublicHealthMarketShareMetadata(PUBLIC_HEALTH_MARKET_SEEDS[0]);
  assert.equal(metadata.title, 'دستگاه سونوگرافی پرتابل در تهران');
  assert.match(metadata.description, /شرکت تجهیز درمان آریا/);
  assert.match(metadata.description, /بازسازی‌شده/);
});
