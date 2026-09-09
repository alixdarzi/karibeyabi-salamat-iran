import type {
  AdminMarketQueueItem,
  CreateMarketListingBody,
  MarketModerationAction,
  OwnerMarketListingView,
  ResubmitMarketListingBody,
  ReviewAdminMarketListingBody,
} from '../contracts/market-operations.js';
import type { EntityIdProvider } from '../contracts/providers.js';
import { canEnterPortal, hasStaffCapability, type AuthenticatedPrincipal } from '../domain/access-control.js';
import type { PrivateFile } from '../domain/model.js';
import { OperationalError } from './errors.js';
import { isKnownIranCityPair } from '../reference/iran-locations.js';

export interface NormalizedMarketListingInput extends Omit<CreateMarketListingBody, 'title' | 'category' | 'sellerType' | 'cityId' | 'cityName' | 'district' | 'description' | 'priceText' | 'privateAddress' | 'imageFileIds' | 'documentFileIds' | 'equipment' | 'space'> {
  title: string;
  category: string;
  sellerType: string;
  cityId: string;
  cityName: string;
  district?: string;
  description: string;
  priceText?: string;
  privateAddress?: string;
  imageFiles: PrivateFile[];
  documentFiles: PrivateFile[];
  equipment?: NonNullable<CreateMarketListingBody['equipment']>;
  space?: NonNullable<CreateMarketListingBody['space']>;
}

export interface MarketOperationsRepository {
  listForOwner(ownerUserId: string): Promise<OwnerMarketListingView[]>;
  findOwnedListing(listingId: string, ownerUserId: string): Promise<{ kind: 'equipment' | 'space'; status: string; updatedAt: string } | null>;
  findPrivateFiles(fileIds: string[]): Promise<PrivateFile[]>;
  createListing(input: { listingId: string; ownerUserId: string; submissionActionId: string; body: NormalizedMarketListingInput; now: string }): Promise<boolean>;
  resubmitListing(input: { listingId: string; ownerUserId: string; expectedUpdatedAt: string; submissionActionId: string; body: NormalizedMarketListingInput; now: string }): Promise<boolean>;
  listPending(): Promise<AdminMarketQueueItem[]>;
  moderateListing(input: {
    listingId: string;
    actorUserId: string;
    action: MarketModerationAction;
    reason: string;
    expectedUpdatedAt: string;
    now: string;
    eventId: string;
  }): Promise<boolean>;
}

function text(value: unknown, label: string, minimum: number, maximum: number, optional = false): string | undefined {
  if (value === undefined || value === null || value === '') {
    if (optional) return undefined;
    throw new OperationalError('validation_error', `${label} الزامی است.`);
  }
  if (typeof value !== 'string') throw new OperationalError('validation_error', `${label} معتبر نیست.`);
  const normalized = value.replace(/\s+/g, ' ').trim();
  if (normalized.length < minimum || normalized.length > maximum) {
    throw new OperationalError('validation_error', `${label} باید بین ${minimum.toLocaleString('fa-IR')} تا ${maximum.toLocaleString('fa-IR')} نویسه باشد.`);
  }
  return normalized;
}

function optionalNumber(value: unknown, label: string, minimum: number, maximum: number): number | undefined {
  if (value === undefined || value === null || value === '') return undefined;
  if (typeof value !== 'number' || !Number.isFinite(value) || value < minimum || value > maximum) {
    throw new OperationalError('validation_error', `${label} معتبر نیست.`);
  }
  return value;
}

function requiredNumber(value: unknown, label: string, minimum: number, maximum: number, integer = false): number {
  const normalized = optionalNumber(value, label, minimum, maximum);
  if (normalized === undefined || (integer && !Number.isInteger(normalized))) {
    throw new OperationalError('validation_error', `${label} معتبر نیست.`);
  }
  return normalized;
}

function requiredBoolean(value: unknown, label: string): boolean {
  if (typeof value !== 'boolean') throw new OperationalError('validation_error', `${label} معتبر نیست.`);
  return value;
}

function coordinates(latitude: unknown, longitude: unknown, required: boolean): { latitude?: number; longitude?: number } {
  const lat = optionalNumber(latitude, 'عرض جغرافیایی', 24, 40);
  const lng = optionalNumber(longitude, 'طول جغرافیایی', 44, 64);
  if ((lat === undefined) !== (lng === undefined) || (required && lat === undefined)) {
    throw new OperationalError('validation_error', 'مختصات موقعیت باید کامل ثبت شود.');
  }
  return lat === undefined ? {} : { latitude: lat, longitude: lng };
}

function uniqueIds(value: unknown, label: string, maximum: number): string[] {
  if (!Array.isArray(value) || value.some((item) => typeof item !== 'string')) {
    throw new OperationalError('validation_error', `${label} معتبر نیست.`);
  }
  const ids = [...new Set(value.map((item) => item.trim()).filter(Boolean))];
  if (ids.length > maximum || ids.some((id) => id.length > 160)) {
    throw new OperationalError('validation_error', `حداکثر ${maximum.toLocaleString('fa-IR')} ${label} مجاز است.`);
  }
  return ids;
}

function assertMarketActor(principal: AuthenticatedPrincipal): void {
  if (principal.accountStatus !== 'active' || (!canEnterPortal(principal, 'candidate') && !canEnterPortal(principal, 'employer'))) {
    throw new OperationalError('forbidden', 'حساب فعال کارجو یا کارفرما برای ثبت آگهی بازار لازم است.');
  }
}

function reason(value: unknown): string {
  return text(value, 'دلیل اقدام', 8, 500) as string;
}

function expectedIso(value: unknown, label: string): string {
  if (typeof value !== 'string' || !Number.isFinite(Date.parse(value))) {
    throw new OperationalError('validation_error', `${label} معتبر نیست.`);
  }
  return new Date(value).toISOString();
}

async function normalizeBody(repository: MarketOperationsRepository, ownerUserId: string, body: CreateMarketListingBody): Promise<NormalizedMarketListingInput> {
  if (body.kind !== 'equipment' && body.kind !== 'space') throw new OperationalError('validation_error', 'نوع آگهی بازار معتبر نیست.');
  const cityId = text(body.cityId, 'شهر', 2, 60) as string;
  const cityName = text(body.cityName, 'نام شهر', 2, 60) as string;
  if (!isKnownIranCityPair(cityId, cityName)) throw new OperationalError('validation_error', 'استان و شهر انتخاب‌شده در فهرست کشوری معتبر نیست.');
  const imageFileIds = uniqueIds(body.imageFileIds, 'تصویر', 10);
  const documentFileIds = uniqueIds(body.documentFileIds, 'سند', 5);
  const files = await repository.findPrivateFiles([...imageFileIds, ...documentFileIds]);
  if (files.length !== imageFileIds.length + documentFileIds.length) throw new OperationalError('file_rejected', 'یکی از فایل‌های آگهی پیدا نشد.');
  const byId = new Map(files.map((file) => [file.id, file]));
  const imageFiles = imageFileIds.map((id) => byId.get(id) as PrivateFile);
  const documentFiles = documentFileIds.map((id) => byId.get(id) as PrivateFile);
  for (const file of files) {
    if (file.ownerUserId !== ownerUserId || file.deletedAt || file.scanStatus !== 'clean') {
      throw new OperationalError('file_rejected', 'فایل آگهی متعلق به این حساب یا آماده استفاده نیست.');
    }
  }
  if (imageFiles.some((file) => file.purpose !== 'market_listing_image') || documentFiles.some((file) => file.purpose !== 'market_listing_document')) {
    throw new OperationalError('file_rejected', 'کاربرد فایل با بخش آگهی سازگار نیست.');
  }
  const showApproximateLocation = requiredBoolean(body.showApproximateLocation, 'تنظیم نمایش موقعیت تقریبی');
  const publicPoint = coordinates(body.publicLatitude, body.publicLongitude, body.kind === 'space' && showApproximateLocation);
  const privatePoint = coordinates(body.privateLatitude, body.privateLongitude, false);
  if (body.kind === 'equipment' && showApproximateLocation) {
    throw new OperationalError('validation_error', 'موقعیت تقریبی عمومی فقط برای فضای درمانی فعال است.');
  }
  const priceModes = new Set(['fixed', 'range', 'negotiable', 'rent']);
  if (!priceModes.has(body.priceMode)) throw new OperationalError('validation_error', 'روش قیمت‌گذاری معتبر نیست.');
  if (body.kind === 'equipment' && body.priceMode === 'rent') throw new OperationalError('validation_error', 'روش قیمت‌گذاری دستگاه معتبر نیست.');
  if (body.kind === 'space' && body.priceMode === 'range') throw new OperationalError('validation_error', 'روش قیمت‌گذاری فضای درمانی معتبر نیست.');
  const priceText = text(body.priceText, 'قیمت', 2, 160, body.priceMode === 'negotiable');
  const district = text(body.district, 'محله', 2, 100, true);
  const privateAddress = text(body.privateAddress, 'نشانی خصوصی', 5, 500, true);
  const base = {
    kind: body.kind,
    title: text(body.title, 'عنوان', 6, 120) as string,
    category: text(body.category, 'دسته', 2, 80) as string,
    sellerType: text(body.sellerType, 'نوع آگهی‌دهنده', 2, 80) as string,
    cityId,
    cityName,
    ...(district ? { district } : {}),
    description: text(body.description, 'شرح آگهی', 30, 3000) as string,
    priceMode: body.priceMode,
    ...(priceText ? { priceText } : {}),
    showApproximateLocation: body.kind === 'space' && showApproximateLocation,
    ...(publicPoint.latitude !== undefined ? { publicLatitude: publicPoint.latitude, publicLongitude: publicPoint.longitude } : {}),
    ...(privateAddress ? { privateAddress } : {}),
    ...(privatePoint.latitude !== undefined ? { privateLatitude: privatePoint.latitude, privateLongitude: privatePoint.longitude } : {}),
    imageFiles,
    documentFiles,
  };
  if (body.kind === 'equipment') {
    if (!body.equipment || body.space) throw new OperationalError('validation_error', 'مشخصات دستگاه کامل نیست.');
    const conditions = new Set(['new', 'refurbished', 'used', 'needs_repair']);
    if (!conditions.has(body.equipment.condition)) throw new OperationalError('validation_error', 'وضعیت دستگاه معتبر نیست.');
    const manufactureYear = body.equipment.manufactureYear === undefined
      ? undefined
      : requiredNumber(body.equipment.manufactureYear, 'سال ساخت', 1900, 2100, true);
    const serviceStatus = text(body.equipment.serviceStatus, 'وضعیت سرویس', 2, 300, true);
    const warranty = text(body.equipment.warranty, 'گارانتی', 2, 200, true);
    const documentsSummary = text(body.equipment.documentsSummary, 'خلاصه مدارک', 2, 500, true);
    return {
      ...base,
      equipment: {
        brand: text(body.equipment.brand, 'برند', 1, 100) as string,
        model: text(body.equipment.model, 'مدل', 1, 120) as string,
        condition: body.equipment.condition,
        ...(manufactureYear !== undefined ? { manufactureYear } : {}),
        ...(serviceStatus ? { serviceStatus } : {}),
        ...(warranty ? { warranty } : {}),
        ...(documentsSummary ? { documentsSummary } : {}),
      },
    };
  }
  if (!body.space || body.equipment) throw new OperationalError('validation_error', 'مشخصات فضای درمانی کامل نیست.');
  const transferTypes = new Set(['rent', 'deposit_and_rent', 'sale', 'shared', 'equipped_transfer']);
  if (!transferTypes.has(body.space.transferType)) throw new OperationalError('validation_error', 'نوع واگذاری معتبر نیست.');
  const rooms = body.space.rooms === undefined ? undefined : requiredNumber(body.space.rooms, 'تعداد اتاق', 0, 1000, true);
  const claimedUse = text(body.space.claimedUse, 'کاربری ادعایی', 2, 300, true);
  return {
    ...base,
    space: {
      spaceType: text(body.space.spaceType, 'نوع فضا', 2, 100) as string,
      transferType: body.space.transferType,
      areaSquareMeters: requiredNumber(body.space.areaSquareMeters, 'متراژ', 1, 100000),
      ...(rooms !== undefined ? { rooms } : {}),
      ...(claimedUse ? { claimedUse } : {}),
      elevator: requiredBoolean(body.space.elevator, 'آسانسور'),
      parking: requiredBoolean(body.space.parking, 'پارکینگ'),
      accessible: requiredBoolean(body.space.accessible, 'دسترسی مناسب'),
    },
  };
}

export class MarketOperationsService {
  constructor(private readonly dependencies: { repository: MarketOperationsRepository; ids: EntityIdProvider }) {}

  async readMine(principal: AuthenticatedPrincipal) {
    assertMarketActor(principal);
    return { listings: await this.dependencies.repository.listForOwner(principal.userId) };
  }

  async create(principal: AuthenticatedPrincipal, body: CreateMarketListingBody, now: string) {
    assertMarketActor(principal);
    const actionNow = expectedIso(now, 'زمان ثبت');
    const normalized = await normalizeBody(this.dependencies.repository, principal.userId, body);
    const listingId = this.dependencies.ids.create('market_listing');
    if (!await this.dependencies.repository.createListing({
      listingId,
      ownerUserId: principal.userId,
      submissionActionId: this.dependencies.ids.create('market_submission_action'),
      body: normalized,
      now: actionNow,
    })) {
      throw new OperationalError('conflict', 'آگهی بازار ثبت نشد؛ دوباره تلاش کنید.');
    }
    return this.readMine(principal);
  }

  async resubmit(principal: AuthenticatedPrincipal, listingId: string, body: ResubmitMarketListingBody, now: string) {
    assertMarketActor(principal);
    const id = text(listingId, 'شناسه آگهی', 1, 160) as string;
    const current = await this.dependencies.repository.findOwnedListing(id, principal.userId);
    if (!current) throw new OperationalError('not_found', 'آگهی متعلق به این حساب پیدا نشد.');
    if (current.status !== 'needs_correction') throw new OperationalError('conflict', 'فقط آگهی نیازمند اصلاح را می‌توان دوباره فرستاد.');
    if (current.kind !== body.kind) throw new OperationalError('validation_error', 'نوع آگهی هنگام اصلاح قابل تغییر نیست.');
    const normalized = await normalizeBody(this.dependencies.repository, principal.userId, body);
    const changed = await this.dependencies.repository.resubmitListing({
      listingId: id,
      ownerUserId: principal.userId,
      expectedUpdatedAt: expectedIso(body.expectedUpdatedAt, 'نسخه آگهی'),
      submissionActionId: this.dependencies.ids.create('market_submission_action'),
      body: normalized,
      now: expectedIso(now, 'زمان ثبت'),
    });
    if (!changed) throw new OperationalError('conflict', 'آگهی تغییر کرده است؛ فهرست را تازه کنید.');
    return this.readMine(principal);
  }

  async readAdmin(principal: AuthenticatedPrincipal) {
    if (!hasStaffCapability(principal, 'review_marketplace')) throw new OperationalError('forbidden', 'دسترسی بررسی بازار برای این حساب فعال نیست.');
    const listings = await this.dependencies.repository.listPending();
    return {
      equipment: listings.filter((item) => item.kind === 'equipment'),
      spaces: listings.filter((item) => item.kind === 'space'),
    };
  }

  async moderate(principal: AuthenticatedPrincipal, listingId: string, body: ReviewAdminMarketListingBody, now: string) {
    if (!hasStaffCapability(principal, 'review_marketplace')) throw new OperationalError('forbidden', 'دسترسی بررسی بازار برای این حساب فعال نیست.');
    const actions = new Set<MarketModerationAction>(['approve', 'request_changes', 'hide', 'reject']);
    if (!actions.has(body.action)) throw new OperationalError('validation_error', 'اقدام بررسی معتبر نیست.');
    const changed = await this.dependencies.repository.moderateListing({
      listingId: text(listingId, 'شناسه آگهی', 1, 160) as string,
      actorUserId: principal.userId,
      action: body.action,
      reason: reason(body.reason),
      expectedUpdatedAt: expectedIso(body.expectedUpdatedAt, 'نسخه آگهی'),
      now: expectedIso(now, 'زمان اقدام'),
      eventId: this.dependencies.ids.create('market_moderation_event'),
    });
    if (!changed) throw new OperationalError('conflict', 'آگهی تغییر کرده یا دیگر در صف نیست؛ فهرست را تازه کنید.');
    return this.readAdmin(principal);
  }
}
