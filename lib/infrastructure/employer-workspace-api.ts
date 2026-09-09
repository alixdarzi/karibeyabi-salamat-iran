import { EmployerWorkspaceService } from '../application/employer-workspace-service.js';
import { D1EmployerWorkspaceStore, ensureEmployerWorkspacePersistence } from './d1-employer-workspace-store.js';

export async function createEmployerWorkspaceService(database: D1Database): Promise<EmployerWorkspaceService> {
  await ensureEmployerWorkspacePersistence(database);
  return new EmployerWorkspaceService({
    repository: new D1EmployerWorkspaceStore(database),
    ids: { create: () => crypto.randomUUID() },
  });
}

export function employerRouteIds(request: Request): { organizationId: string; branchId: string; jobId: string } {
  const parts = new URL(request.url).pathname.split('/').filter(Boolean).map(decodeURIComponent);
  return {
    organizationId: parts[parts.indexOf('organizations') + 1] ?? '',
    branchId: parts.includes('branches') ? parts[parts.indexOf('branches') + 1] ?? '' : '',
    jobId: parts.includes('jobs') ? parts[parts.indexOf('jobs') + 1] ?? '' : '',
  };
}
