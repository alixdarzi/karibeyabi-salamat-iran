import type { ApplicationStatus, IsoDateTime } from '../domain/model.js';

export type EngagementActorRole = 'candidate' | 'employer';
export type InterviewMethod = 'in_person' | 'phone' | 'video';

export interface ApplicationEngagementTarget {
  applicationId: string;
  candidateUserId: string;
  organizationId: string;
  applicationStatus: ApplicationStatus;
  applicationUpdatedAt: IsoDateTime;
}

export interface EngagementMessage {
  id: string;
  senderUserId: string;
  senderRole: EngagementActorRole;
  body: string;
  createdAt: IsoDateTime;
  readAt?: IsoDateTime;
}

export interface EmployerApplicationNote {
  id: string;
  authorUserId: string;
  body: string;
  createdAt: IsoDateTime;
}

export interface InterviewOptionView {
  id: string;
  startsAt: IsoDateTime;
  endsAt: IsoDateTime;
}

export interface InterviewProposalView {
  id: string;
  proposedByUserId: string;
  method: InterviewMethod;
  locationLabel?: string;
  options: InterviewOptionView[];
  selectedOptionId?: string;
  status: 'proposed' | 'scheduled' | 'declined' | 'cancelled';
  createdAt: IsoDateTime;
  respondedAt?: IsoDateTime;
}

export interface ApplicationEngagementView {
  applicationId: string;
  messages: EngagementMessage[];
  interviewProposals: InterviewProposalView[];
  employerNotes?: EmployerApplicationNote[];
}

export interface InAppNotification {
  id: string;
  type: 'message_received' | 'interview_proposed' | 'interview_scheduled' | 'interview_declined';
  title: string;
  body: string;
  entityType: 'application';
  entityId: string;
  readAt?: IsoDateTime;
  createdAt: IsoDateTime;
}

export interface SendApplicationMessageBody {
  body: string;
}

export interface AddEmployerNoteBody {
  body: string;
}

export interface CreateInterviewProposalBody {
  method: InterviewMethod;
  locationLabel?: string;
  options: Array<{ startsAt: string; endsAt: string }>;
}

export interface RespondToInterviewProposalBody {
  action: 'select' | 'decline';
  optionId?: string;
}

export interface MarkNotificationsReadBody {
  notificationIds: string[];
}
