import { AdminOperationsService } from '../application/admin-operations-service.js';
import { D1AdminOperationsStore, ensureAdminOperationsPersistence } from './d1-admin-operations-store.js';

export async function createAdminOperationsService(database: D1Database): Promise<AdminOperationsService> {
  await ensureAdminOperationsPersistence(database);
  return new AdminOperationsService({
    repository: new D1AdminOperationsStore(database),
    ids: { create: () => crypto.randomUUID() },
  });
}

export function adminRouteIds(request: Request): {
  jobId: string;
  organizationId: string;
  entitlementId: string;
} {
  const parts = new URL(request.url).pathname.split('/').filter(Boolean).map(decodeURIComponent);
  return {
    jobId: parts.includes('jobs') ? parts[parts.indexOf('jobs') + 1] ?? '' : '',
    organizationId: parts.includes('organizations') ? parts[parts.indexOf('organizations') + 1] ?? '' : '',
    entitlementId: parts.includes('entitlements') ? parts[parts.indexOf('entitlements') + 1] ?? '' : '',
  };
}
