import { mapPublicOrganizations, type PublicOrganizationBranchDatabaseRow, type PublicOrganizationDatabaseRow } from '../application/public-organizations.js';
import type { PublicJob } from '../contracts/public-jobs.js';
import type { PublicOrganization } from '../contracts/public-organizations.js';

export async function readPublicOrganizations(database: D1Database, jobs: readonly PublicJob[]): Promise<PublicOrganization[]> {
  const [organizationRows, branchRows] = await Promise.all([
    database.prepare(
      `SELECT o.id, o.public_name, o.verification_status, p.organization_type, p.introduction
       FROM public_organizations o
       JOIN public_organization_profiles p ON p.organization_id = o.id
       WHERE o.verification_status IN ('verified', 'pending')
       ORDER BY o.public_name ASC`,
    ).all<PublicOrganizationDatabaseRow>(),
    database.prepare(
      `SELECT id, organization_id, public_name, city_name, district, is_primary, status
       FROM public_organization_branches
       WHERE status = 'active'
       ORDER BY organization_id ASC, is_primary DESC, public_name ASC`,
    ).all<PublicOrganizationBranchDatabaseRow>(),
  ]);
  return mapPublicOrganizations(organizationRows.results ?? [], branchRows.results ?? [], jobs);
}
