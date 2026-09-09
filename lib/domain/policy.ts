import type { ApplicationStatus, Location, ReviewStatus, StaffRole } from './model.js';

export const OTP_POLICY = Object.freeze({
  ttlSeconds: 120,
  resendCooldownSeconds: 60,
  maxVerificationAttempts: 5,
  maxRequestsPerMobilePerHour: 5,
  maxRequestsPerIpPerHour: 20,
  sessionTtlSeconds: 30 * 24 * 60 * 60,
});

export const FILE_POLICIES = Object.freeze({
  resume: { maxBytes: 5 * 1024 * 1024, contentTypes: ['application/pdf'] },
  professional_credential: {
    maxBytes: 8 * 1024 * 1024,
    contentTypes: ['application/pdf', 'image/jpeg', 'image/png'],
  },
  identity_evidence: {
    maxBytes: 8 * 1024 * 1024,
    contentTypes: ['application/pdf', 'image/jpeg', 'image/png'],
  },
  candidate_photo: {
    maxBytes: 5 * 1024 * 1024,
    contentTypes: ['image/jpeg', 'image/png', 'image/webp'],
  },
  application_answer: {
    maxBytes: 10 * 1024 * 1024,
    contentTypes: ['application/pdf', 'image/jpeg', 'image/png'],
  },
  message_attachment: {
    maxBytes: 10 * 1024 * 1024,
    contentTypes: ['application/pdf', 'image/jpeg', 'image/png'],
  },
  market_listing_image: {
    maxBytes: 8 * 1024 * 1024,
    contentTypes: ['image/jpeg', 'image/png', 'image/webp'],
  },
  market_listing_document: {
    maxBytes: 10 * 1024 * 1024,
    contentTypes: ['application/pdf', 'image/jpeg', 'image/png'],
  },
});

const applicationTransitions: Record<ApplicationStatus, ReadonlySet<ApplicationStatus>> = {
  submitted: new Set(['viewed', 'under_review', 'rejected', 'withdrawn']),
  viewed: new Set(['under_review', 'interview_proposed', 'rejected', 'withdrawn']),
  under_review: new Set(['interview_proposed', 'selected', 'rejected', 'withdrawn']),
  interview_proposed: new Set(['under_review', 'interview_scheduled', 'rejected', 'withdrawn']),
  interview_scheduled: new Set(['selected', 'rejected', 'withdrawn']),
  selected: new Set([]),
  rejected: new Set([]),
  withdrawn: new Set([]),
};

export function canTransitionApplication(from: ApplicationStatus, to: ApplicationStatus): boolean {
  return applicationTransitions[from].has(to);
}

export function countsAsConfirmedHire(input: {
  applicationStatus: ApplicationStatus;
  candidateConfirmation: 'not_applicable' | 'pending_candidate' | 'confirmed' | 'declined';
}): boolean {
  return input.applicationStatus === 'selected' && input.candidateConfirmation === 'confirmed';
}

export function canOrganizationMemberViewCandidatePrivateData(input: {
  applicationExists: boolean;
  memberActive: boolean;
  viewerOrganizationId: string;
  jobOrganizationId: string;
}): boolean {
  return (
    input.applicationExists &&
    input.memberActive &&
    input.viewerOrganizationId === input.jobOrganizationId
  );
}

export function canCandidateViewEmployerPhone(input: {
  applicationExists: boolean;
  organizationVerificationStatus: ReviewStatus;
}): boolean {
  return input.applicationExists && input.organizationVerificationStatus === 'verified';
}

export interface PublicJobLocation {
  label: string;
  cityCode: string;
  district?: string;
  precision: 'city' | 'district';
  mapCenter: {
    latitude: number;
    longitude: number;
  };
}

export function toPublicJobLocation(location: Location): PublicJobLocation | null {
  if (!location.showApproximateMap) return null;
  if (location.publicLatitude === undefined || location.publicLongitude === undefined) return null;
  return {
    label: location.label,
    cityCode: location.cityCode,
    district: location.publicPrecision === 'district' ? location.district : undefined,
    precision: location.publicPrecision,
    mapCenter: {
      latitude: location.publicLatitude,
      longitude: location.publicLongitude,
    },
  };
}

export function canViewCredentialEvidence(input: { staffRole?: StaffRole }): boolean {
  return input.staffRole === 'admin' || input.staffRole === 'moderator';
}

export function canReadConversation(input: {
  isParticipant: boolean;
  staffRole?: StaffRole;
  hasLinkedOpenAbuseReport: boolean;
}): boolean {
  if (input.isParticipant) return true;
  if (!input.hasLinkedOpenAbuseReport) return false;
  return input.staffRole === 'admin' || input.staffRole === 'moderator' || input.staffRole === 'support';
}

const digitMap: Record<string, string> = {
  '۰': '0', '۱': '1', '۲': '2', '۳': '3', '۴': '4',
  '۵': '5', '۶': '6', '۷': '7', '۸': '8', '۹': '9',
  '٠': '0', '١': '1', '٢': '2', '٣': '3', '٤': '4',
  '٥': '5', '٦': '6', '٧': '7', '٨': '8', '٩': '9',
};

export function normalizeIranianMobile(value: string): string | null {
  let digits = value.replace(/[۰-۹٠-٩]/g, (digit) => digitMap[digit] ?? digit);
  digits = digits.replace(/[\s()-]/g, '');
  if (digits.startsWith('+')) digits = digits.slice(1);
  if (digits.startsWith('0098')) digits = digits.slice(4);
  else if (digits.startsWith('98')) digits = digits.slice(2);
  else if (digits.startsWith('0')) digits = digits.slice(1);
  return /^9\d{9}$/.test(digits) ? `+98${digits}` : null;
}

export function isDuplicateApplication(input: {
  existingJobId: string;
  existingCandidateUserId: string;
  requestedJobId: string;
  requestedCandidateUserId: string;
}): boolean {
  return (
    input.existingJobId === input.requestedJobId &&
    input.existingCandidateUserId === input.requestedCandidateUserId
  );
}
