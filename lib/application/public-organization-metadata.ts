import type { PublicOrganization } from '../contracts/public-organizations.js';

export function buildPublicOrganizationMetadata(organization: PublicOrganization): { title: string; description: string } {
  const city = organization.branches[0]?.city;
  return {
    title: organization.name,
    description: `${organization.type}${city ? ` در ${city}` : ''}؛ معرفی مرکز، شعب و ${organization.activeJobs.length.toLocaleString('fa-IR')} فرصت شغلی فعال.`,
  };
}
