export type MarketParticipantRole = 'owner' | 'interested';

export interface MarketConversationSummary {
  id: string;
  listingId: string;
  listingTitle: string;
  listingKind: 'equipment' | 'space';
  participantRole: MarketParticipantRole;
  lastMessagePreview?: string;
  unreadCount: number;
  canSend: boolean;
  updatedAt: string;
}

export interface MarketMessageView {
  id: string;
  senderRole: MarketParticipantRole;
  body: string;
  createdAt: string;
  readAt?: string;
}

export interface MarketConversationView extends MarketConversationSummary {
  messages: MarketMessageView[];
}

export interface MarketConversationWorkspace {
  conversations: MarketConversationSummary[];
}

export interface MarketMessageReportReceipt {
  id: string;
  status: 'open';
  createdAt: string;
}

export interface MarketMessageReportQueueItem {
  id: string;
  listingId: string;
  listingTitle: string;
  listingKind: 'equipment' | 'space';
  messageId: string;
  reporterUserId: string;
  reasonCode: 'misleading_information' | 'privacy_violation' | 'harassment' | 'payment_request' | 'impersonation' | 'other';
  details?: string;
  priority: 'normal' | 'high' | 'urgent';
  status: 'open' | 'closed';
  createdAt: string;
  updatedAt: string;
}

export interface MarketMessageReportDetail extends MarketMessageReportQueueItem {
  exactMessage: MarketMessageView;
}

export interface CreateMarketMessageReportBody {
  reasonCode: MarketMessageReportQueueItem['reasonCode'];
  details?: string;
}

export interface ResolveMarketMessageReportBody {
  action: 'close';
  reason: string;
  expectedUpdatedAt: string;
}
