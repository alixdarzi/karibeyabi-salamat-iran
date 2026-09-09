import type { HealthMarketListingStatus } from '../domain/model.js';

export type MarketOperationKind = 'equipment' | 'space';
export type MarketModerationAction = 'approve' | 'request_changes' | 'hide' | 'reject';

export interface MarketEquipmentSubmission {
  brand: string;
  model: string;
  condition: 'new' | 'refurbished' | 'used' | 'needs_repair';
  manufactureYear?: number;
  serviceStatus?: string;
  warranty?: string;
  documentsSummary?: string;
}

export interface MarketSpaceSubmission {
  spaceType: string;
  transferType: 'rent' | 'deposit_and_rent' | 'sale' | 'shared' | 'equipped_transfer';
  areaSquareMeters: number;
  rooms?: number;
  claimedUse?: string;
  elevator: boolean;
  parking: boolean;
  accessible: boolean;
}

export interface CreateMarketListingBody {
  kind: MarketOperationKind;
  title: string;
  category: string;
  sellerType: string;
  cityId: string;
  cityName: string;
  district?: string;
  description: string;
  priceMode: 'fixed' | 'range' | 'negotiable' | 'rent';
  priceText?: string;
  showApproximateLocation: boolean;
  publicLatitude?: number;
  publicLongitude?: number;
  privateAddress?: string;
  privateLatitude?: number;
  privateLongitude?: number;
  imageFileIds: string[];
  documentFileIds: string[];
  equipment?: MarketEquipmentSubmission;
  space?: MarketSpaceSubmission;
}

export interface ResubmitMarketListingBody extends CreateMarketListingBody {
  expectedUpdatedAt: string;
}

export interface OwnerMarketListingView {
  id: string;
  kind: MarketOperationKind;
  title: string;
  category: string;
  cityName: string;
  status: HealthMarketListingStatus;
  reviewReason?: string;
  imageCount: number;
  documentCount: number;
  submittedAt?: string;
  updatedAt: string;
}

export interface OwnerMarketWorkspace {
  listings: OwnerMarketListingView[];
}

export interface AdminMarketFileView {
  id: string;
  purpose: 'market_listing_image' | 'market_listing_document';
  filename: string;
  contentType: string;
}

export interface AdminMarketQueueItem {
  id: string;
  kind: MarketOperationKind;
  title: string;
  sellerType: string;
  cityName: string;
  district?: string;
  category: string;
  priceText?: string;
  primaryDetail: string;
  secondaryDetail: string;
  showApproximateLocation: boolean;
  hasPrivateLocation: boolean;
  files: AdminMarketFileView[];
  status: 'pending_review';
  submittedAt: string;
  updatedAt: string;
}

export interface AdminMarketWorkspace {
  equipment: AdminMarketQueueItem[];
  spaces: AdminMarketQueueItem[];
}

export interface ReviewAdminMarketListingBody {
  action: MarketModerationAction;
  reason: string;
  expectedUpdatedAt: string;
}
