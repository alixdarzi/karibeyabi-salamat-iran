import type { PublicJob } from '../contracts/public-jobs.js';
import type { PublicOrganization, PublicOrganizationBranch } from '../contracts/public-organizations.js';

export type PublicOrganizationDatabaseRow = {
  id: string;
  public_name: string;
  verification_status: string;
  organization_type: string;
  introduction: string;
};

export type PublicOrganizationBranchDatabaseRow = {
  id: string;
  organization_id: string;
  public_name: string;
  city_name: string;
  district: string;
  is_primary: number;
  status: string;
};

export function mapPublicOrganizations(
  organizations: readonly PublicOrganizationDatabaseRow[],
  branches: readonly PublicOrganizationBranchDatabaseRow[],
  jobs: readonly PublicJob[],
): PublicOrganization[] {
  const publicBranches = branches.reduce<Map<string, PublicOrganizationBranch[]>>((grouped, branch) => {
    if (branch.status !== 'active') return grouped;
    const current = grouped.get(branch.organization_id) ?? [];
    current.push({ id: branch.id, name: branch.public_name, city: branch.city_name, district: branch.district, primary: branch.is_primary === 1 });
    grouped.set(branch.organization_id, current);
    return grouped;
  }, new Map());

  return organizations
    .filter((organization) => organization.verification_status === 'verified' || organization.verification_status === 'pending')
    .map((organization) => ({
      id: organization.id,
      name: organization.public_name,
      type: organization.organization_type,
      introduction: organization.introduction,
      verified: organization.verification_status === 'verified',
      branches: (publicBranches.get(organization.id) ?? []).sort((a, b) => Number(b.primary) - Number(a.primary)),
      activeJobs: jobs.filter((job) => job.organizationId === organization.id),
    }));
}
