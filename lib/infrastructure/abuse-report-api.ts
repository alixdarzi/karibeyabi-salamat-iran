import { AbuseReportService } from '../application/abuse-report-service.js';
import { D1AbuseReportStore, ensureAbuseReportPersistence } from './d1-abuse-report-store.js';

export async function createAbuseReportService(database: D1Database): Promise<AbuseReportService> {
  await ensureAbuseReportPersistence(database);
  return new AbuseReportService({
    repository: new D1AbuseReportStore(database),
    ids: { create: () => crypto.randomUUID() },
  });
}

export function reportIdFromRequest(request: Request): string {
  const parts = new URL(request.url).pathname.split('/').filter(Boolean).map(decodeURIComponent);
  return parts.includes('reports') ? parts[parts.indexOf('reports') + 1] ?? '' : '';
}
