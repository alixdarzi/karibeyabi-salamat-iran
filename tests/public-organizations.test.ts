import assert from 'node:assert/strict';
import test from 'node:test';
import { buildPublicOrganizationMetadata } from '../lib/application/public-organization-metadata.js';
import { mapPublicOrganizations, type PublicOrganizationBranchDatabaseRow, type PublicOrganizationDatabaseRow } from '../lib/application/public-organizations.js';
import { PUBLIC_JOB_SEEDS } from '../lib/contracts/public-jobs.js';

const organizationRows: PublicOrganizationDatabaseRow[] = [
  { id: 'org-icu', public_name: 'بیمارستان سپیدار', verification_status: 'verified', organization_type: 'بیمارستان خصوصی', introduction: 'معرفی مرکز' },
  { id: 'org-hidden', public_name: 'مرکز تعلیق‌شده', verification_status: 'suspended', organization_type: 'درمانگاه', introduction: 'نباید عمومی شود' },
];

const branchRows: PublicOrganizationBranchDatabaseRow[] = [
  { id: 'branch-main', organization_id: 'org-icu', public_name: 'شعبه اصلی', city_name: 'تهران', district: 'تهرانپارس', is_primary: 1, status: 'active' },
  { id: 'branch-hidden', organization_id: 'org-icu', public_name: 'شعبه خصوصی', city_name: 'تهران', district: 'نشانی پنهان', is_primary: 0, status: 'hidden' },
];

test('public organization mapping excludes suspended organizations and hidden branches', () => {
  const organizations = mapPublicOrganizations(organizationRows, branchRows, PUBLIC_JOB_SEEDS);
  assert.equal(organizations.length, 1);
  assert.equal(organizations[0].branches.length, 1);
  assert.equal(organizations[0].branches[0].district, 'تهرانپارس');
  assert.equal(organizations[0].activeJobs[0].organizationId, 'org-icu');
});

test('organization metadata is specific and contains no review claim', () => {
  const organization = mapPublicOrganizations(organizationRows, branchRows, PUBLIC_JOB_SEEDS)[0];
  const metadata = buildPublicOrganizationMetadata(organization);
  assert.equal(metadata.title, 'بیمارستان سپیدار');
  assert.match(metadata.description, /بیمارستان خصوصی در تهران/);
  assert.doesNotMatch(metadata.description, /امتیاز|نظر/);
});
