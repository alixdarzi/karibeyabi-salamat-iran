import type { JobQuestionType } from '../domain/model.js';

export type EmployerOrganizationType =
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

export type EmployerJobStatus =
  | 'draft'
  | 'published_pending_review'
  | 'active_verified'
  | 'paused'
  | 'expired'
  | 'closed'
  | 'removed';

export interface EmployerOrganizationSummary {
  id: string;
  publicName: string;
  type: EmployerOrganizationType;
  introduction: string;
  verificationStatus: 'pending' | 'verified' | 'needs_correction' | 'rejected' | 'suspended';
  updatedAt: string;
}

export interface EmployerBranchView {
  id: string;
  publicName: string;
  cityId: string;
  cityName: string;
  district: string;
  addressPrivate: string;
  isPrimary: boolean;
  status: 'active' | 'hidden';
  updatedAt: string;
}

export interface EmployerJobView {
  id: string;
  title: string;
  branchId: string;
  branchName: string;
  cityName: string;
  district: string;
  showApproximateLocation: boolean;
  status: EmployerJobStatus;
  statusLabel: string;
  applicantCount: number;
  updatedAt: string;
}

export interface EmployerWorkspace {
  organization: EmployerOrganizationSummary;
  branches: EmployerBranchView[];
  jobs: EmployerJobView[];
  quota: {
    freeActiveSlots: 1;
    bonusActiveSlots: number;
    usedActiveSlots: number;
    availableActiveSlots: number;
  };
}

export interface CreateEmployerOrganizationBody {
  publicName: string;
  type: EmployerOrganizationType;
  introduction?: string;
  primaryBranch: {
    publicName: string;
    cityId: string;
    cityName: string;
    district?: string;
    addressPrivate?: string;
  };
}

export interface UpdateEmployerOrganizationBody {
  publicName: string;
  type: EmployerOrganizationType;
  introduction?: string;
  expectedUpdatedAt: string;
}

export interface CreateEmployerBranchBody {
  publicName: string;
  cityId: string;
  cityName: string;
  district?: string;
  addressPrivate?: string;
}

export interface EmployerJobQuestionInput {
  prompt: string;
  type: JobQuestionType;
  required: boolean;
  options?: string[];
  condition?: { questionIndex: number; operator: 'equals' | 'not_equals' | 'contains'; value: string | number | boolean };
}

export interface CreateEmployerJobBody {
  mode: 'draft' | 'review';
  branchId: string;
  title: string;
  primaryOccupation: string;
  alternativeOccupations: string[];
  specialty: string;
  serviceLine: string;
  professionalRole: string;
  openings: number;
  city: string;
  district: string;
  privateAddress: string;
  workplaceType: string;
  employmentType: string;
  shift: string;
  detailedSchedule: boolean;
  weekdays: string[];
  startTime: string;
  endTime: string;
  showApproximateLocation: boolean;
  publicLatitude: number;
  publicLongitude: number;
  degree: string;
  experience: string;
  planStatus: string;
  requiresLocationLicense: boolean;
  licenseArea: string;
  skills: string;
  responsibilities: string;
  specialConditionsEnabled: boolean;
  genderPreference: string;
  agePreference: string;
  specialConditionsReason: string;
  compensationBasis: string;
  minimumCompensation: string;
  maximumCompensation: string;
  percentage: string;
  settlementPeriod: string;
  compensationLabel: string;
  benefits: string[];
  resumeRequired: boolean;
  credentialRequired: boolean;
  questions: EmployerJobQuestionInput[];
}

export interface UpdateEmployerJobBody {
  action: 'publish' | 'pause' | 'close';
  expectedUpdatedAt: string;
}
