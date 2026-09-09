import type { ApplicationStatus } from '../domain/model.js';
import { countsAsConfirmedHire } from '../domain/policy.js';

export const PRODUCT_ANALYTICS_EVENTS = [
  'job_viewed',
  'application_started',
  'application_completed',
  'applicant_viewed',
  'interview_proposed',
  'interview_scheduled',
  'confirmed_hire',
] as const;

export type ProductAnalyticsEventName = (typeof PRODUCT_ANALYTICS_EVENTS)[number];
export type AnalyticsSurface = 'results_list' | 'jobs_map' | 'job_detail_page';
export type ApplicantStage = 'new' | 'under_review' | 'interview_proposed' | 'interview_scheduled' | 'selected' | 'rejected';

export interface ProductAnalyticsPayloads {
  job_viewed: { jobRef: string; surface: AnalyticsSurface };
  application_started: { jobRef: string; surface: AnalyticsSurface };
  application_completed: { jobRef: string; surface: AnalyticsSurface };
  applicant_viewed: { jobRef: string; stage: ApplicantStage };
  interview_proposed: { jobRef: string };
  interview_scheduled: { jobRef: string };
  confirmed_hire: { jobRef: string; confirmationMethod: 'in_product' };
}

export type ProductAnalyticsEvent = {
  [Name in ProductAnalyticsEventName]: {
    name: Name;
    schemaVersion: 1;
    occurredAt: string;
    properties: ProductAnalyticsPayloads[Name];
  };
}[ProductAnalyticsEventName];

export interface AnalyticsSink {
  record(event: ProductAnalyticsEvent): void;
}

export interface MemoryAnalyticsSink extends AnalyticsSink {
  clear(): void;
  snapshot(): readonly ProductAnalyticsEvent[];
}

const allowedKeys: { [Name in ProductAnalyticsEventName]: readonly (keyof ProductAnalyticsPayloads[Name])[] } = {
  job_viewed: ['jobRef', 'surface'],
  application_started: ['jobRef', 'surface'],
  application_completed: ['jobRef', 'surface'],
  applicant_viewed: ['jobRef', 'stage'],
  interview_proposed: ['jobRef'],
  interview_scheduled: ['jobRef'],
  confirmed_hire: ['jobRef', 'confirmationMethod'],
};

const surfaces = new Set<AnalyticsSurface>(['results_list', 'jobs_map', 'job_detail_page']);
const applicantStages = new Set<ApplicantStage>(['new', 'under_review', 'interview_proposed', 'interview_scheduled', 'selected', 'rejected']);
const safeJobReference = /^[a-z0-9][a-z0-9_-]{0,63}$/i;

function validatedProperties<Name extends ProductAnalyticsEventName>(name: Name, input: ProductAnalyticsPayloads[Name]): ProductAnalyticsPayloads[Name] {
  const properties = input as unknown as Record<string, unknown>;
  const permitted = new Set<string>(allowedKeys[name] as readonly string[]);
  const unexpected = Object.keys(properties).filter((key) => !permitted.has(key));
  if (unexpected.length > 0) throw new Error(`Analytics payload contains blocked properties: ${unexpected.join(', ')}`);

  if (typeof properties.jobRef !== 'string' || !safeJobReference.test(properties.jobRef)) {
    throw new Error('Analytics job reference must be a public, non-personal slug.');
  }
  if ('surface' in properties && !surfaces.has(properties.surface as AnalyticsSurface)) {
    throw new Error('Analytics surface is not allowlisted.');
  }
  if ('stage' in properties && !applicantStages.has(properties.stage as ApplicantStage)) {
    throw new Error('Analytics applicant stage is not allowlisted.');
  }
  if ('confirmationMethod' in properties && properties.confirmationMethod !== 'in_product') {
    throw new Error('Analytics confirmation method is not allowlisted.');
  }
  return input;
}

export function createProductAnalyticsEvent<Name extends ProductAnalyticsEventName>(
  name: Name,
  properties: ProductAnalyticsPayloads[Name],
  occurredAt = new Date().toISOString(),
): Extract<ProductAnalyticsEvent, { name: Name }> {
  return {
    name,
    schemaVersion: 1,
    occurredAt,
    properties: validatedProperties(name, properties),
  } as unknown as Extract<ProductAnalyticsEvent, { name: Name }>;
}

export function createMemoryAnalyticsSink(capacity = 100): MemoryAnalyticsSink {
  if (!Number.isInteger(capacity) || capacity < 1) throw new Error('Analytics memory capacity must be a positive integer.');
  const events: ProductAnalyticsEvent[] = [];
  return {
    record(event) {
      events.push(event);
      if (events.length > capacity) events.splice(0, events.length - capacity);
    },
    snapshot() {
      return events.map((event) => ({ ...event, properties: { ...event.properties } } as ProductAnalyticsEvent));
    },
    clear() {
      events.length = 0;
    },
  };
}

const previewMemorySink = createMemoryAnalyticsSink();
let activeSink: AnalyticsSink = previewMemorySink;

export function recordProductEvent<Name extends ProductAnalyticsEventName>(name: Name, properties: ProductAnalyticsPayloads[Name]): void {
  activeSink.record(createProductAnalyticsEvent(name, properties));
}

export function configureAnalyticsSink(sink: AnalyticsSink): () => void {
  const previousSink = activeSink;
  activeSink = sink;
  return () => {
    activeSink = previousSink;
  };
}

export function previewAnalyticsSnapshot(): readonly ProductAnalyticsEvent[] {
  return previewMemorySink.snapshot();
}

export function clearPreviewAnalytics(): void {
  previewMemorySink.clear();
}

export function recordConfirmedHire(input: {
  jobRef: string;
  applicationStatus: ApplicationStatus;
  candidateConfirmation: 'not_applicable' | 'pending_candidate' | 'confirmed' | 'declined';
}): boolean {
  if (!countsAsConfirmedHire(input)) return false;
  recordProductEvent('confirmed_hire', { jobRef: input.jobRef, confirmationMethod: 'in_product' });
  return true;
}
