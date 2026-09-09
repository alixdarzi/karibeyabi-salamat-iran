export type MarketListingReportReasonCode =
  | 'misleading_information'
  | 'unsafe_equipment'
  | 'suspected_counterfeit'
  | 'ownership_or_authority'
  | 'space_use_or_license'
  | 'privacy_violation'
  | 'payment_request'
  | 'other';

export type MarketListingReportPriority = 'normal' | 'high' | 'urgent';
export type MarketListingReportStatus = 'open' | 'closed';
export type MarketListingReportResolutionAction = 'close' | 'hide_listing';

export interface CreateMarketListingReportBody {
  reasonCode: MarketListingReportReasonCode;
  details?: string;
}

export interface MarketListingReportReceipt {
  id: string;
  status: 'open';
  createdAt: string;
}

export interface MarketListingReportQueueItem {
  id: string;
  listingId: string;
  listingTitle: string;
  listingKind: 'equipment' | 'space';
  sellerName: string;
  cityName: string;
  district?: string;
  reporterUserId: string;
  reasonCode: MarketListingReportReasonCode;
  details?: string;
  priority: MarketListingReportPriority;
  status: MarketListingReportStatus;
  createdAt: string;
  updatedAt: string;
}

export interface MarketListingReportWorkspace {
  reports: MarketListingReportQueueItem[];
}

export interface ResolveMarketListingReportBody {
  action: MarketListingReportResolutionAction;
  reason: string;
  expectedUpdatedAt: string;
}
