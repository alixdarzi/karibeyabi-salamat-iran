import type { PublicJob } from '../contracts/public-jobs.js';

export type PublicJobDatabaseRow = {
  id: string;
  organization_id: string;
  title: string;
  employer_name: string;
  organization_verification_status: string;
  city_name: string;
  district: string | null;
  schedule_text: string;
  salary_text: string;
  category: string;
  status: string;
  show_approximate_location: number;
  public_latitude: number | null;
  public_longitude: number | null;
  available_from_text: string;
  description: string;
  requirements_json: string;
  published_at: string | null;
};

export function isPublicJobStatus(status: string): boolean {
  return status === 'active_verified' || status === 'published_pending_review';
}

function parseRequirements(value: string): string[] {
  try {
    const parsed: unknown = JSON.parse(value);
    return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === 'string').slice(0, 6) : [];
  } catch {
    return [];
  }
}

function newestWithinDays(publishedAt: string | null, now: Date, days: number): boolean {
  if (!publishedAt) return false;
  const timestamp = Date.parse(publishedAt);
  if (!Number.isFinite(timestamp)) return false;
  const age = now.getTime() - timestamp;
  return age >= 0 && age <= days * 86_400_000;
}

export function mapPublicJobRow(row: PublicJobDatabaseRow, now = new Date()): PublicJob | null {
  if (!isPublicJobStatus(row.status)) return null;
  const showMap = row.show_approximate_location === 1 && row.public_latitude !== null && row.public_longitude !== null;
  return {
    id: row.id,
    organizationId: row.organization_id,
    title: row.title,
    employer: row.employer_name,
    city: row.city_name,
    district: row.district || 'محدوده اعلام نشده',
    schedule: row.schedule_text,
    salary: row.salary_text,
    category: row.category,
    verified: row.organization_verification_status === 'verified',
    fresh: newestWithinDays(row.published_at, now, 14),
    showApproximateLocation: showMap,
    ...(showMap ? { latitude: row.public_latitude as number, longitude: row.public_longitude as number } : {}),
    availableFrom: row.available_from_text,
    description: row.description,
    requirements: parseRequirements(row.requirements_json),
  };
}
