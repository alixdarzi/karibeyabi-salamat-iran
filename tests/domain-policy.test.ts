import assert from 'node:assert/strict';
import test from 'node:test';
import {
  canCandidateViewEmployerPhone,
  canOrganizationMemberViewCandidatePrivateData,
  canReadConversation,
  canTransitionApplication,
  canViewCredentialEvidence,
  countsAsConfirmedHire,
  isDuplicateApplication,
  normalizeIranianMobile,
  toPublicJobLocation,
} from '../lib/domain/policy.js';
import type { Location } from '../lib/domain/model.js';

test('Iranian mobile numbers normalize to E.164', () => {
  assert.equal(normalizeIranianMobile('0912 123 4567'), '+989121234567');
  assert.equal(normalizeIranianMobile('+98-912-123-4567'), '+989121234567');
  assert.equal(normalizeIranianMobile('۰۹۱۲۱۲۳۴۵۶۷'), '+989121234567');
  assert.equal(normalizeIranianMobile('02112345678'), null);
});

test('application transition rules reject terminal-state changes', () => {
  assert.equal(canTransitionApplication('submitted', 'under_review'), true);
  assert.equal(canTransitionApplication('interview_scheduled', 'selected'), true);
  assert.equal(canTransitionApplication('rejected', 'under_review'), false);
  assert.equal(canTransitionApplication('withdrawn', 'selected'), false);
});

test('candidate private data is visible only to active members of the job organization after application', () => {
  assert.equal(canOrganizationMemberViewCandidatePrivateData({
    applicationExists: true,
    memberActive: true,
    viewerOrganizationId: 'org-1',
    jobOrganizationId: 'org-1',
  }), true);
  assert.equal(canOrganizationMemberViewCandidatePrivateData({
    applicationExists: false,
    memberActive: true,
    viewerOrganizationId: 'org-1',
    jobOrganizationId: 'org-1',
  }), false);
  assert.equal(canOrganizationMemberViewCandidatePrivateData({
    applicationExists: true,
    memberActive: true,
    viewerOrganizationId: 'org-2',
    jobOrganizationId: 'org-1',
  }), false);
});

test('candidate sees employer phone only after application to a verified organization', () => {
  assert.equal(canCandidateViewEmployerPhone({ applicationExists: true, organizationVerificationStatus: 'verified' }), true);
  assert.equal(canCandidateViewEmployerPhone({ applicationExists: false, organizationVerificationStatus: 'verified' }), false);
  assert.equal(canCandidateViewEmployerPhone({ applicationExists: true, organizationVerificationStatus: 'pending' }), false);
});

const workplaceLocation: Location = {
  id: 'location-1',
  organizationId: 'org-1',
  label: 'شعبه مرکزی',
  provinceCode: '23',
  cityCode: 'tehran',
  district: 'تهرانپارس',
  addressPrivate: 'نشانی دقیق داخلی',
  latitude: 35.739531,
  longitude: 51.531284,
  showApproximateMap: true,
  publicLatitude: 35.73,
  publicLongitude: 51.52,
  publicPrecision: 'district',
  isPublicFacility: false,
};

test('public job location exposes only the employer-approved approximate center', () => {
  const publicLocation = toPublicJobLocation(workplaceLocation);
  assert.deepEqual(publicLocation, {
    label: 'شعبه مرکزی',
    cityCode: 'tehran',
    district: 'تهرانپارس',
    precision: 'district',
    mapCenter: { latitude: 35.73, longitude: 51.52 },
  });
  assert.equal(publicLocation && 'addressPrivate' in publicLocation, false);
  assert.equal(publicLocation && 'latitude' in publicLocation, false);
});

test('public job location stays hidden unless the employer opts in', () => {
  assert.equal(toPublicJobLocation({ ...workplaceLocation, showApproximateMap: false }), null);
});

test('city-level public location omits the district label', () => {
  const publicLocation = toPublicJobLocation({ ...workplaceLocation, publicPrecision: 'city' });
  assert.equal(publicLocation?.precision, 'city');
  assert.equal(publicLocation?.district, undefined);
});

test('credential evidence is limited to moderation staff', () => {
  assert.equal(canViewCredentialEvidence({ staffRole: 'admin' }), true);
  assert.equal(canViewCredentialEvidence({ staffRole: 'moderator' }), true);
  assert.equal(canViewCredentialEvidence({ staffRole: 'support' }), false);
  assert.equal(canViewCredentialEvidence({}), false);
});

test('support reads messages only for a linked open abuse report', () => {
  assert.equal(canReadConversation({ isParticipant: true, hasLinkedOpenAbuseReport: false }), true);
  assert.equal(canReadConversation({ isParticipant: false, staffRole: 'support', hasLinkedOpenAbuseReport: true }), true);
  assert.equal(canReadConversation({ isParticipant: false, staffRole: 'support', hasLinkedOpenAbuseReport: false }), false);
});

test('confirmed hire requires both employer selection and candidate confirmation', () => {
  assert.equal(countsAsConfirmedHire({ applicationStatus: 'selected', candidateConfirmation: 'confirmed' }), true);
  assert.equal(countsAsConfirmedHire({ applicationStatus: 'selected', candidateConfirmation: 'pending_candidate' }), false);
  assert.equal(countsAsConfirmedHire({ applicationStatus: 'under_review', candidateConfirmation: 'confirmed' }), false);
});

test('duplicate application key is job plus candidate', () => {
  assert.equal(isDuplicateApplication({ existingJobId: 'job-1', existingCandidateUserId: 'user-1', requestedJobId: 'job-1', requestedCandidateUserId: 'user-1' }), true);
  assert.equal(isDuplicateApplication({ existingJobId: 'job-1', existingCandidateUserId: 'user-1', requestedJobId: 'job-2', requestedCandidateUserId: 'user-1' }), false);
});
