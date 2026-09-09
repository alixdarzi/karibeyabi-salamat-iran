export type IsoDateTime = string;
export type EntityId = string;

export type AccountRole = 'candidate' | 'employer';
export type StaffRole = 'admin' | 'moderator' | 'support';
export type AccountStatus = 'active' | 'suspended' | 'deletion_pending' | 'anonymized';

export interface User {
  id: EntityId;
  mobileE164: string;
  status: AccountStatus;
  accountRoles: AccountRole[];
  createdAt: IsoDateTime;
  updatedAt: IsoDateTime;
  deletionRequestedAt?: IsoDateTime;
}

export type Gender = 'woman' | 'man' | 'other' | 'prefer_not_to_say';
export type MaritalStatus = 'single' | 'married' | 'other' | 'prefer_not_to_say';
export type EmploymentType =
  | 'full_time'
  | 'part_time'
  | 'contract'
  | 'temporary'
  | 'per_shift'
  | 'percentage_based';
export type ShiftType = 'morning' | 'evening' | 'night' | 'rotating' | 'flexible';

export interface CandidateProfile {
  id: EntityId;
  userId: EntityId;
  displayName?: string;
  occupationId: EntityId;
  specialtyIds: EntityId[];
  serviceLineIds: EntityId[];
  preferredCityIds: EntityId[];
  education: EducationRecord[];
  workExperience: WorkExperience[];
  skills: string[];
  preferredEmploymentTypes: EmploymentType[];
  preferredShifts: ShiftType[];
  expectedCompensation?: CompensationTerms;
  availableFrom?: string;
  birthDate?: string;
  gender?: Gender;
  maritalStatus?: MaritalStatus;
  photoFileId?: EntityId;
  completionPercent: number;
  updatedAt: IsoDateTime;
}

export interface EducationRecord {
  id: EntityId;
  degree: string;
  field: string;
  institution?: string;
  graduationYear?: number;
}

export interface WorkExperience {
  id: EntityId;
  title: string;
  organizationName: string;
  startedOn: string;
  endedOn?: string;
  current: boolean;
  description?: string;
}

export type CredentialType =
  | 'identity_evidence'
  | 'professional_license'
  | 'degree'
  | 'plan_completion'
  | 'other';
export type ReviewStatus = 'not_submitted' | 'pending' | 'verified' | 'needs_correction' | 'rejected';

export interface Credential {
  id: EntityId;
  candidateProfileId: EntityId;
  type: CredentialType;
  label: string;
  licenseNumber?: string;
  expiresOn?: string;
  evidenceFileId: EntityId;
  reviewStatus: ReviewStatus;
  reviewedAt?: IsoDateTime;
  reviewReason?: string;
}

export interface ResumeVersion {
  id: EntityId;
  candidateProfileId: EntityId;
  fileId: EntityId;
  originalFilename: string;
  createdAt: IsoDateTime;
  isCurrent: boolean;
}

export type OrganizationType =
  | 'hospital'
  | 'clinic'
  | 'medical_office'
  | 'laboratory'
  | 'pharmacy'
  | 'rehabilitation_center'
  | 'dental_center'
  | 'home_care'
  | 'company'
  | 'other';

export interface Organization {
  id: EntityId;
  legalName: string;
  publicName: string;
  type: OrganizationType;
  description?: string;
  logoFileId?: EntityId;
  verificationStatus: ReviewStatus;
  phoneE164?: string;
  createdAt: IsoDateTime;
}

export type OrganizationMemberRole = 'owner' | 'recruiter';

export interface OrganizationMember {
  id: EntityId;
  organizationId: EntityId;
  userId: EntityId;
  role: OrganizationMemberRole;
  status: 'invited' | 'active' | 'revoked';
  invitedAt: IsoDateTime;
  joinedAt?: IsoDateTime;
}

export interface Location {
  id: EntityId;
  organizationId: EntityId;
  label: string;
  provinceCode: string;
  cityCode: string;
  district?: string;
  addressPrivate?: string;
  latitude?: number;
  longitude?: number;
  showApproximateMap: boolean;
  publicLatitude?: number;
  publicLongitude?: number;
  publicPrecision: 'city' | 'district';
  isPublicFacility: boolean;
}

export type CompensationBasis =
  | 'fixed'
  | 'range'
  | 'negotiable'
  | 'hourly'
  | 'per_shift'
  | 'percentage';
export type SettlementPeriod = 'monthly' | 'weekly' | 'daily' | 'per_shift' | 'per_case' | 'negotiable';

export interface CompensationTerms {
  basis: CompensationBasis;
  minimumRials?: number;
  maximumRials?: number;
  percentage?: number;
  settlementPeriod?: SettlementPeriod;
  displayText?: string;
}

export interface WeeklyScheduleWindow {
  weekday: 0 | 1 | 2 | 3 | 4 | 5 | 6;
  startTime?: string;
  endTime?: string;
  shift?: ShiftType;
}

export type JobStatus =
  | 'draft'
  | 'published_pending_review'
  | 'active_verified'
  | 'paused'
  | 'expired'
  | 'closed'
  | 'removed';

export interface Job {
  id: EntityId;
  organizationId: EntityId;
  locationId: EntityId;
  createdByMemberId: EntityId;
  title: string;
  primaryOccupationId: EntityId;
  acceptedOccupationIds: EntityId[];
  specialtyIds: EntityId[];
  serviceLineIds: EntityId[];
  professionalCapacityIds: EntityId[];
  employmentType: EmploymentType;
  schedule: WeeklyScheduleWindow[];
  shifts: ShiftType[];
  compensation: CompensationTerms;
  openings: number;
  minimumExperienceMonths?: number;
  requiredDegree?: string;
  requiredLicenseIds: EntityId[];
  responsibilities: string;
  benefits?: string[];
  requirements?: string[];
  status: JobStatus;
  publishedAt?: IsoDateTime;
  expiresAt?: IsoDateTime;
  createdAt: IsoDateTime;
  updatedAt: IsoDateTime;
}

export type JobQuestionType =
  | 'short_text'
  | 'long_text'
  | 'number'
  | 'boolean'
  | 'single_choice'
  | 'multiple_choice'
  | 'date'
  | 'file';

export interface JobQuestionCondition {
  questionId: EntityId;
  operator: 'equals' | 'not_equals' | 'contains';
  value: string | number | boolean;
}

export interface JobQuestion {
  id: EntityId;
  jobId: EntityId;
  prompt: string;
  type: JobQuestionType;
  required: boolean;
  position: number;
  options?: string[];
  condition?: JobQuestionCondition;
}

export type ApplicationStatus =
  | 'submitted'
  | 'viewed'
  | 'under_review'
  | 'interview_proposed'
  | 'interview_scheduled'
  | 'selected'
  | 'rejected'
  | 'withdrawn';

export interface CandidateProfileSnapshot {
  displayName?: string;
  mobileE164: string;
  occupationId: EntityId;
  specialtyIds: EntityId[];
  serviceLineIds: EntityId[];
  preferredCityIds: EntityId[];
  education: EducationRecord[];
  workExperience: WorkExperience[];
  skills: string[];
  preferredEmploymentTypes: EmploymentType[];
  preferredShifts: ShiftType[];
  expectedCompensation?: CompensationTerms;
  availableFrom?: string;
  capturedAt: IsoDateTime;
}

export interface Application {
  id: EntityId;
  jobId: EntityId;
  candidateUserId: EntityId;
  resumeVersionId: EntityId;
  profileSnapshot: CandidateProfileSnapshot;
  status: ApplicationStatus;
  hiringConfirmation: 'not_applicable' | 'pending_candidate' | 'confirmed' | 'declined';
  submittedAt: IsoDateTime;
  updatedAt: IsoDateTime;
  withdrawnAt?: IsoDateTime;
}

export interface ApplicationAnswer {
  id: EntityId;
  applicationId: EntityId;
  questionId: EntityId;
  value: string | number | boolean | string[];
  fileId?: EntityId;
}

export interface StatusEvent {
  id: EntityId;
  applicationId: EntityId;
  fromStatus?: ApplicationStatus;
  toStatus: ApplicationStatus;
  actorUserId: EntityId;
  actorRole: 'candidate' | 'employer' | 'system';
  reason?: string;
  createdAt: IsoDateTime;
}

export interface Conversation {
  id: EntityId;
  applicationId: EntityId;
  organizationId: EntityId;
  candidateUserId: EntityId;
  createdAt: IsoDateTime;
}

export interface Message {
  id: EntityId;
  conversationId: EntityId;
  senderUserId: EntityId;
  body: string;
  attachmentFileId?: EntityId;
  createdAt: IsoDateTime;
  readAt?: IsoDateTime;
}

export interface InterviewProposal {
  id: EntityId;
  applicationId: EntityId;
  proposedByUserId: EntityId;
  options: Array<{ id: EntityId; startsAt: IsoDateTime; endsAt: IsoDateTime }>;
  selectedOptionId?: EntityId;
  status: 'proposed' | 'scheduled' | 'declined' | 'cancelled';
  createdAt: IsoDateTime;
}

export interface Notification {
  id: EntityId;
  userId: EntityId;
  type: string;
  title: string;
  body: string;
  channel: 'in_app' | 'sms';
  entityType?: string;
  entityId?: EntityId;
  readAt?: IsoDateTime;
  createdAt: IsoDateTime;
}

export interface ModerationCase {
  id: EntityId;
  type: 'job' | 'organization' | 'credential' | 'abuse_report';
  entityId: EntityId;
  conversationId?: EntityId;
  status: 'open' | 'needs_correction' | 'approved' | 'rejected' | 'suspended' | 'restored';
  reasonCode: string;
  details?: string;
  assignedStaffUserId?: EntityId;
  createdAt: IsoDateTime;
  resolvedAt?: IsoDateTime;
}

export interface Entitlement {
  id: EntityId;
  organizationId: EntityId;
  type: 'active_job_slot' | 'job_extension' | 'featured_job';
  quantity: number;
  consumed: number;
  startsAt: IsoDateTime;
  endsAt?: IsoDateTime;
  grantedByStaffUserId?: EntityId;
}

export interface AuditLog {
  id: EntityId;
  actorUserId?: EntityId;
  actorStaffRole?: StaffRole;
  action: string;
  entityType: string;
  entityId: EntityId;
  reason?: string;
  metadata?: Record<string, string | number | boolean | null>;
  createdAt: IsoDateTime;
}

export type HealthMarketKind = 'equipment' | 'space';
export type HealthMarketListingStatus =
  | 'draft'
  | 'pending_review'
  | 'active_verified'
  | 'needs_correction'
  | 'paused'
  | 'expired'
  | 'closed'
  | 'removed';

export interface HealthMarketListing {
  id: EntityId;
  kind: HealthMarketKind;
  ownerUserId: EntityId;
  organizationId?: EntityId;
  title: string;
  category: string;
  sellerType: string;
  cityId: string;
  cityName: string;
  district?: string;
  description: string;
  priceMode: 'fixed' | 'range' | 'negotiable' | 'rent';
  priceText?: string;
  status: HealthMarketListingStatus;
  showApproximateLocation: boolean;
  publicLatitude?: number;
  publicLongitude?: number;
  createdAt: IsoDateTime;
  updatedAt: IsoDateTime;
  publishedAt?: IsoDateTime;
}

export interface MarketEquipmentDetails {
  listingId: EntityId;
  brand: string;
  model: string;
  condition: 'new' | 'refurbished' | 'used' | 'needs_repair';
  manufactureYear?: number;
  serviceStatus?: string;
  warranty?: string;
  documentsSummary?: string;
}

export interface MarketSpaceDetails {
  listingId: EntityId;
  spaceType: string;
  transferType: 'rent' | 'deposit_and_rent' | 'sale' | 'shared' | 'equipped_transfer';
  areaSquareMeters: number;
  rooms?: number;
  claimedUse?: string;
  elevator: boolean;
  parking: boolean;
  accessible: boolean;
}

export type PrivateFilePurpose =
  | 'resume'
  | 'professional_credential'
  | 'identity_evidence'
  | 'candidate_photo'
  | 'application_answer'
  | 'message_attachment'
  | 'market_listing_image'
  | 'market_listing_document';

export interface PrivateFile {
  id: EntityId;
  ownerUserId: EntityId;
  purpose: PrivateFilePurpose;
  objectKey: string;
  originalFilename: string;
  contentType: string;
  sizeBytes: number;
  sha256: string;
  scanStatus: 'pending' | 'clean' | 'blocked' | 'failed';
  createdAt: IsoDateTime;
  deletedAt?: IsoDateTime;
}
