import { ApplicationEngagementService } from '../application/application-engagement-service.js';
import { D1ApplicationEngagementStore } from './d1-application-engagement-store.js';

export function createApplicationEngagementService(database: D1Database): ApplicationEngagementService {
  return new ApplicationEngagementService({
    repository: new D1ApplicationEngagementStore(database),
    ids: { create: () => crypto.randomUUID() },
  });
}

export function applicationIdFromRequest(request: Request): string {
  const parts = new URL(request.url).pathname.split('/').filter(Boolean).map(decodeURIComponent);
  return parts[parts.indexOf('applications') + 1] ?? '';
}

export function proposalIdFromRequest(request: Request): string {
  const parts = new URL(request.url).pathname.split('/').filter(Boolean).map(decodeURIComponent);
  return parts[parts.indexOf('interview-proposals') + 1] ?? '';
}
