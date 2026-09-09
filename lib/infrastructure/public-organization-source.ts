import { env } from 'cloudflare:workers';
import { PUBLIC_JOB_SEEDS } from '../contracts/public-jobs.js';
import { PUBLIC_ORGANIZATION_PROFILE_SEEDS, type PublicOrganization } from '../contracts/public-organizations.js';
import { ensureJobPersistence, readPublicJobs } from './d1-job-store.js';
import { readPublicOrganizations } from './d1-organization-store.js';

export type PublicOrganizationSourceResult = {
  source: 'persistent' | 'demo_fallback';
  organizations: PublicOrganization[];
};

function fallbackOrganizations(): PublicOrganization[] {
  return PUBLIC_ORGANIZATION_PROFILE_SEEDS.map((organization) => ({
    ...organization,
    branches: organization.branches.map((branch) => ({ ...branch })),
    activeJobs: PUBLIC_JOB_SEEDS.filter((job) => job.organizationId === organization.id).map((job) => ({ ...job, requirements: [...job.requirements] })),
  }));
}

export async function loadPublicOrganizations(): Promise<PublicOrganizationSourceResult> {
  const database = (env as unknown as { DB?: D1Database }).DB;
  if (database) {
    try {
      await ensureJobPersistence(database);
      const jobs = await readPublicJobs(database);
      return { source: 'persistent', organizations: await readPublicOrganizations(database, jobs) };
    } catch {
      // Public profile pages remain readable during a storage outage.
    }
  }
  return { source: 'demo_fallback', organizations: fallbackOrganizations() };
}

export async function loadPublicOrganization(organizationId: string): Promise<{ source: PublicOrganizationSourceResult['source']; organization: PublicOrganization } | null> {
  const result = await loadPublicOrganizations();
  const organization = result.organizations.find((item) => item.id === organizationId);
  return organization ? { source: result.source, organization } : null;
}
