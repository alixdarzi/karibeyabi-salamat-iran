import type {
  AdminMarketFileView,
  AdminMarketQueueItem,
  OwnerMarketListingView,
} from '../contracts/market-operations.js';
import type { PrivateFile } from '../domain/model.js';
import type { MarketOperationsRepository, NormalizedMarketListingInput } from '../application/market-operations-service.js';
import { ensureApplicationPersistence } from './d1-application-store.js';
import { ensureMarketPersistence } from './d1-market-store.js';

type PrivateFileRow = {
  id: string;
  owner_user_id: string;
  purpose: PrivateFile['purpose'];
  object_key: string;
  original_filename: string;
  content_type: string;
  size_bytes: number;
  sha256: string;
  scan_status: PrivateFile['scanStatus'];
  created_at: string;
  deleted_at: string | null;
};

type OwnerRow = {
  id: string;
  kind: 'equipment' | 'space';
  title: string;
  category: string;
  city_name: string;
  status: OwnerMarketListingView['status'];
  review_reason: string | null;
  image_count: number;
  document_count: number;
  published_at: string | null;
  updated_at: string;
};

type QueueRow = {
  id: string;
  kind: 'equipment' | 'space';
  title: string;
  seller_type: string;
  city_name: string;
  district: string | null;
  category: string;
  price_text: string | null;
  show_approximate_location: number;
  has_private_location: number;
  published_at: string;
  updated_at: string;
  brand: string | null;
  model: string | null;
  item_condition: string | null;
  space_type: string | null;
  transfer_type: string | null;
  area_sqm: number | null;
};

type QueueFileRow = {
  listing_id: string;
  id: string;
  purpose: AdminMarketFileView['purpose'];
  original_filename: string;
  content_type: string;
};

const readyDatabases = new WeakSet<object>();

export async function ensureMarketOperationsPersistence(database: D1Database): Promise<void> {
  const key = database as unknown as object;
  if (readyDatabases.has(key)) return;
  await ensureApplicationPersistence(database);
  await ensureMarketPersistence(database);
  readyDatabases.add(key);
}

function mapPrivateFile(row: PrivateFileRow): PrivateFile {
  return {
    id: row.id,
    ownerUserId: row.owner_user_id,
    purpose: row.purpose,
    objectKey: row.object_key,
    originalFilename: row.original_filename,
    contentType: row.content_type,
    sizeBytes: Number(row.size_bytes),
    sha256: row.sha256,
    scanStatus: row.scan_status,
    createdAt: row.created_at,
    ...(row.deleted_at ? { deletedAt: row.deleted_at } : {}),
  };
}

function fileLinkStatement(database: D1Database, listingId: string, ownerUserId: string, file: PrivateFile, marker?: string) {
  const markerClause = marker ? 'AND l.last_submission_action_id = ?' : '';
  return database.prepare(
    `INSERT INTO market_private_files
      (id, listing_id, owner_user_id, purpose, object_key, original_filename,
       content_type, size_bytes, sha256, scan_status, created_at, deleted_at)
     SELECT f.id, l.id, f.owner_user_id, f.purpose, f.object_key, f.original_filename,
            f.content_type, f.size_bytes, f.sha256, f.scan_status, f.created_at, f.deleted_at
     FROM private_files f JOIN market_listings l ON l.id = ?
     WHERE f.id = ? AND f.owner_user_id = ? AND f.scan_status = 'clean' AND f.deleted_at IS NULL
       AND f.purpose IN ('market_listing_image', 'market_listing_document') ${markerClause}`,
  ).bind(listingId, file.id, ownerUserId, ...(marker ? [marker] : []));
}

function detailStatement(database: D1Database, listingId: string, body: NormalizedMarketListingInput, marker?: string) {
  const markerClause = marker ? 'AND last_submission_action_id = ?' : '';
  if (body.kind === 'equipment' && body.equipment) {
    return database.prepare(
      `INSERT INTO market_equipment_details
        (listing_id, brand, model, item_condition, manufacture_year, service_status, warranty, documents_summary)
       SELECT id, ?, ?, ?, ?, ?, ?, ? FROM market_listings
       WHERE id = ? ${markerClause}
       ON CONFLICT(listing_id) DO UPDATE SET brand = excluded.brand, model = excluded.model,
         item_condition = excluded.item_condition, manufacture_year = excluded.manufacture_year,
         service_status = excluded.service_status, warranty = excluded.warranty,
         documents_summary = excluded.documents_summary`,
    ).bind(
      body.equipment.brand,
      body.equipment.model,
      body.equipment.condition,
      body.equipment.manufactureYear ?? null,
      body.equipment.serviceStatus ?? null,
      body.equipment.warranty ?? null,
      body.equipment.documentsSummary ?? null,
      listingId,
      ...(marker ? [marker] : []),
    );
  }
  const space = body.space!;
  return database.prepare(
    `INSERT INTO market_space_details
      (listing_id, space_type, transfer_type, area_sqm, rooms, claimed_use, has_elevator, has_parking, accessible)
     SELECT id, ?, ?, ?, ?, ?, ?, ?, ? FROM market_listings
     WHERE id = ? ${markerClause}
     ON CONFLICT(listing_id) DO UPDATE SET space_type = excluded.space_type,
       transfer_type = excluded.transfer_type, area_sqm = excluded.area_sqm, rooms = excluded.rooms,
       claimed_use = excluded.claimed_use, has_elevator = excluded.has_elevator,
       has_parking = excluded.has_parking, accessible = excluded.accessible`,
  ).bind(
    space.spaceType,
    space.transferType,
    space.areaSquareMeters,
    space.rooms ?? null,
    space.claimedUse ?? null,
    space.elevator ? 1 : 0,
    space.parking ? 1 : 0,
    space.accessible ? 1 : 0,
    listingId,
    ...(marker ? [marker] : []),
  );
}

function locationStatement(database: D1Database, listingId: string, body: NormalizedMarketListingInput, now: string, marker?: string) {
  const markerClause = marker ? 'AND last_submission_action_id = ?' : '';
  return database.prepare(
    `INSERT INTO market_private_locations
      (listing_id, address_private, latitude_private, longitude_private, created_at, updated_at)
     SELECT id, ?, ?, ?, ?, ? FROM market_listings WHERE id = ? ${markerClause}
     ON CONFLICT(listing_id) DO UPDATE SET address_private = excluded.address_private,
       latitude_private = excluded.latitude_private, longitude_private = excluded.longitude_private,
       updated_at = excluded.updated_at`,
  ).bind(
    body.privateAddress ?? null,
    body.privateLatitude ?? null,
    body.privateLongitude ?? null,
    now,
    now,
    listingId,
    ...(marker ? [marker] : []),
  );
}

function incrementSnapshot(database: D1Database, listingId: string, now: string, markerColumn: 'last_submission_action_id' | 'last_moderation_event_id', marker: string, delta: 1 | -1) {
  return database.prepare(
    `UPDATE public_listing_count_snapshots
     SET equipment_count = MAX(0, equipment_count + CASE WHEN (SELECT kind FROM market_listings WHERE id = ?) = 'equipment' THEN ? ELSE 0 END),
         spaces_count = MAX(0, spaces_count + CASE WHEN (SELECT kind FROM market_listings WHERE id = ?) = 'space' THEN ? ELSE 0 END),
         source = 'live', updated_at = ?
     WHERE city_id = (
       SELECT city_id FROM market_listings
       WHERE id = ? AND ${markerColumn} = ?
     )`,
  ).bind(listingId, delta, listingId, delta, now, listingId, marker);
}

export class D1MarketOperationsStore implements MarketOperationsRepository {
  constructor(private readonly database: D1Database) {}

  async listForOwner(ownerUserId: string): Promise<OwnerMarketListingView[]> {
    const result = await this.database.prepare(
      `SELECT l.id, l.kind, l.title, l.category, l.city_name, l.status,
              (SELECT reason FROM market_moderation_events e
               WHERE e.listing_id = l.id ORDER BY e.created_at DESC, e.id DESC LIMIT 1) AS review_reason,
              SUM(CASE WHEN f.purpose = 'market_listing_image' AND f.deleted_at IS NULL THEN 1 ELSE 0 END) AS image_count,
              SUM(CASE WHEN f.purpose = 'market_listing_document' AND f.deleted_at IS NULL THEN 1 ELSE 0 END) AS document_count,
              l.published_at, l.updated_at
       FROM market_listings l
       LEFT JOIN market_private_files f ON f.listing_id = l.id
       WHERE l.owner_user_id = ?
       GROUP BY l.id, l.kind, l.title, l.category, l.city_name, l.status, l.published_at, l.updated_at
       ORDER BY l.updated_at DESC, l.id DESC
       LIMIT 100`,
    ).bind(ownerUserId).all<OwnerRow>();
    return (result.results ?? []).map((row) => ({
      id: row.id,
      kind: row.kind,
      title: row.title,
      category: row.category,
      cityName: row.city_name,
      status: row.status,
      ...(row.review_reason ? { reviewReason: row.review_reason } : {}),
      imageCount: Number(row.image_count),
      documentCount: Number(row.document_count),
      ...(row.published_at ? { submittedAt: row.published_at } : {}),
      updatedAt: row.updated_at,
    }));
  }

  async findOwnedListing(listingId: string, ownerUserId: string) {
    const row = await this.database.prepare(
      `SELECT kind, status, updated_at FROM market_listings WHERE id = ? AND owner_user_id = ?`,
    ).bind(listingId, ownerUserId).first<{ kind: 'equipment' | 'space'; status: string; updated_at: string }>();
    return row ? { kind: row.kind, status: row.status, updatedAt: row.updated_at } : null;
  }

  async findPrivateFiles(fileIds: string[]): Promise<PrivateFile[]> {
    if (!fileIds.length) return [];
    const placeholders = fileIds.map(() => '?').join(', ');
    const result = await this.database.prepare(
      `SELECT id, owner_user_id, purpose, object_key, original_filename, content_type,
              size_bytes, sha256, scan_status, created_at, deleted_at
       FROM private_files WHERE id IN (${placeholders})`,
    ).bind(...fileIds).all<PrivateFileRow>();
    return (result.results ?? []).map(mapPrivateFile);
  }

  async createListing(input: Parameters<MarketOperationsRepository['createListing']>[0]): Promise<boolean> {
    const { body } = input;
    const hasPrivateLocation = Boolean(body.privateAddress || body.privateLatitude !== undefined);
    const statements = [
      this.database.prepare(
        `INSERT INTO market_listings
          (id, kind, owner_user_id, organization_id, title, category, seller_type,
           city_id, city_name, district, description, price_mode, price_text, status,
           show_approximate_location, public_latitude, public_longitude, created_at,
           updated_at, published_at, last_submission_action_id, last_moderation_event_id)
         VALUES (?, ?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending_review', ?, ?, ?, ?, ?, ?, ?, NULL)`,
      ).bind(
        input.listingId,
        body.kind,
        input.ownerUserId,
        body.title,
        body.category,
        body.sellerType,
        body.cityId,
        body.cityName,
        body.district ?? null,
        body.description,
        body.priceMode,
        body.priceText ?? null,
        body.showApproximateLocation ? 1 : 0,
        body.publicLatitude ?? null,
        body.publicLongitude ?? null,
        input.now,
        input.now,
        input.now,
        input.submissionActionId,
      ),
      detailStatement(this.database, input.listingId, body),
      ...(hasPrivateLocation ? [locationStatement(this.database, input.listingId, body, input.now)] : []),
      ...[...body.imageFiles, ...body.documentFiles].map((file) => fileLinkStatement(this.database, input.listingId, input.ownerUserId, file)),
      incrementSnapshot(this.database, input.listingId, input.now, 'last_submission_action_id', input.submissionActionId, 1),
    ];
    const results = await this.database.batch(statements);
    const requiredCount = 2 + (hasPrivateLocation ? 1 : 0) + body.imageFiles.length + body.documentFiles.length;
    // The public map snapshot is a derived cache. A nationally valid city may not
    // have map coordinates yet, so a missing snapshot row must not reject the
    // listing itself. Existing snapshot rows are still updated in the same batch.
    return results.slice(0, requiredCount).every((result) => Number(result.meta.changes ?? 0) === 1);
  }

  async resubmitListing(input: Parameters<MarketOperationsRepository['resubmitListing']>[0]): Promise<boolean> {
    const { body } = input;
    const hasPrivateLocation = Boolean(body.privateAddress || body.privateLatitude !== undefined);
    const results = await this.database.batch([
      this.database.prepare(
        `UPDATE market_listings SET title = ?, category = ?, seller_type = ?, city_id = ?, city_name = ?,
           district = ?, description = ?, price_mode = ?, price_text = ?, status = 'pending_review',
           show_approximate_location = ?, public_latitude = ?, public_longitude = ?, updated_at = ?,
           published_at = ?, last_submission_action_id = ?, last_moderation_event_id = NULL
         WHERE id = ? AND owner_user_id = ? AND status = 'needs_correction' AND updated_at = ?`,
      ).bind(
        body.title, body.category, body.sellerType, body.cityId, body.cityName, body.district ?? null,
        body.description, body.priceMode, body.priceText ?? null, body.showApproximateLocation ? 1 : 0,
        body.publicLatitude ?? null, body.publicLongitude ?? null, input.now, input.now,
        input.submissionActionId, input.listingId, input.ownerUserId, input.expectedUpdatedAt,
      ),
      detailStatement(this.database, input.listingId, body, input.submissionActionId),
      ...(hasPrivateLocation
        ? [locationStatement(this.database, input.listingId, body, input.now, input.submissionActionId)]
        : [this.database.prepare(
          `DELETE FROM market_private_locations WHERE listing_id = ? AND EXISTS (
             SELECT 1 FROM market_listings WHERE id = ? AND last_submission_action_id = ?
           )`,
        ).bind(input.listingId, input.listingId, input.submissionActionId)]),
      this.database.prepare(
        `DELETE FROM market_private_files WHERE listing_id = ? AND EXISTS (
           SELECT 1 FROM market_listings WHERE id = ? AND last_submission_action_id = ?
         )`,
      ).bind(input.listingId, input.listingId, input.submissionActionId),
      ...[...body.imageFiles, ...body.documentFiles].map((file) => fileLinkStatement(this.database, input.listingId, input.ownerUserId, file, input.submissionActionId)),
      incrementSnapshot(this.database, input.listingId, input.now, 'last_submission_action_id', input.submissionActionId, 1),
    ]);
    const fileStart = 4;
    const fileEnd = fileStart + body.imageFiles.length + body.documentFiles.length;
    return Number(results[0]?.meta.changes ?? 0) === 1
      && Number(results[1]?.meta.changes ?? 0) === 1
      && (hasPrivateLocation ? Number(results[2]?.meta.changes ?? 0) === 1 : true)
      && results.slice(fileStart, fileEnd).every((result) => Number(result.meta.changes ?? 0) === 1);
  }

  async listPending(): Promise<AdminMarketQueueItem[]> {
    const [listings, files] = await Promise.all([
      this.database.prepare(
        `SELECT l.id, l.kind, l.title, l.seller_type, l.city_name, l.district, l.category,
                l.price_text, l.show_approximate_location,
                CASE WHEN p.listing_id IS NULL THEN 0 ELSE 1 END AS has_private_location,
                l.published_at, l.updated_at,
                e.brand, e.model, e.item_condition,
                s.space_type, s.transfer_type, s.area_sqm
         FROM market_listings l
         LEFT JOIN market_equipment_details e ON e.listing_id = l.id
         LEFT JOIN market_space_details s ON s.listing_id = l.id
         LEFT JOIN market_private_locations p ON p.listing_id = l.id
         WHERE l.status = 'pending_review'
         ORDER BY l.published_at ASC, l.id
         LIMIT 100`,
      ).all<QueueRow>(),
      this.database.prepare(
        `SELECT f.listing_id, f.id, f.purpose, f.original_filename, f.content_type
         FROM market_private_files f JOIN market_listings l ON l.id = f.listing_id
         WHERE l.status = 'pending_review' AND f.scan_status = 'clean' AND f.deleted_at IS NULL
         ORDER BY f.created_at, f.id`,
      ).all<QueueFileRow>(),
    ]);
    const fileMap = new Map<string, AdminMarketFileView[]>();
    for (const file of files.results ?? []) {
      const current = fileMap.get(file.listing_id) ?? [];
      current.push({ id: file.id, purpose: file.purpose, filename: file.original_filename, contentType: file.content_type });
      fileMap.set(file.listing_id, current);
    }
    return (listings.results ?? []).map((row) => ({
      id: row.id,
      kind: row.kind,
      title: row.title,
      sellerType: row.seller_type,
      cityName: row.city_name,
      ...(row.district ? { district: row.district } : {}),
      category: row.category,
      ...(row.price_text ? { priceText: row.price_text } : {}),
      primaryDetail: row.kind === 'equipment' ? `${row.brand ?? 'برند نامشخص'} · ${row.model ?? 'مدل نامشخص'}` : `${row.space_type ?? row.category} · ${Number(row.area_sqm ?? 0).toLocaleString('fa-IR')} متر`,
      secondaryDetail: row.kind === 'equipment' ? row.item_condition ?? 'وضعیت نامشخص' : row.transfer_type ?? 'نوع واگذاری نامشخص',
      showApproximateLocation: row.show_approximate_location === 1,
      hasPrivateLocation: row.has_private_location === 1,
      files: fileMap.get(row.id) ?? [],
      status: 'pending_review',
      submittedAt: row.published_at,
      updatedAt: row.updated_at,
    }));
  }

  async moderateListing(input: Parameters<MarketOperationsRepository['moderateListing']>[0]): Promise<boolean> {
    const nextStatus = input.action === 'approve' ? 'active_verified' : input.action === 'request_changes' ? 'needs_correction' : 'removed';
    const statements = [
      this.database.prepare(
        `UPDATE market_listings SET status = ?, updated_at = ?,
           published_at = CASE WHEN ? = 'active_verified' THEN COALESCE(published_at, ?) ELSE published_at END,
           last_moderation_event_id = ?
         WHERE id = ? AND status = 'pending_review' AND updated_at = ?`,
      ).bind(nextStatus, input.now, nextStatus, input.now, input.eventId, input.listingId, input.expectedUpdatedAt),
      this.database.prepare(
        `INSERT INTO market_moderation_events (id, listing_id, actor_user_id, action, reason, created_at)
         SELECT ?, id, ?, ?, ?, ? FROM market_listings
         WHERE id = ? AND status = ? AND last_moderation_event_id = ?`,
      ).bind(input.eventId, input.actorUserId, input.action, input.reason, input.now, input.listingId, nextStatus, input.eventId),
    ];
    if (input.action !== 'approve') {
      statements.push(incrementSnapshot(this.database, input.listingId, input.now, 'last_moderation_event_id', input.eventId, -1));
    }
    const results = await this.database.batch(statements);
    return results.slice(0, 2).every((result) => Number(result.meta.changes ?? 0) === 1);
  }
}
