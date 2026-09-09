import assert from 'node:assert/strict';
import test from 'node:test';
import { mapPublicJobRow, type PublicJobDatabaseRow } from '../lib/application/public-jobs.js';
import { buildPublicJobShareMetadata } from '../lib/application/public-job-metadata.js';
import { PUBLIC_JOB_SEEDS } from '../lib/contracts/public-jobs.js';

const jobRow: PublicJobDatabaseRow = {
  id: 'icu', organization_id: 'org-icu', title: 'پرستار بخش ICU', employer_name: 'بیمارستان سپیدار', organization_verification_status: 'verified',
  city_name: 'تهران', district: 'تهرانپارس', schedule_text: 'شیفت چرخشی', salary_text: '۲۸ تا ۳۴ میلیون تومان',
  category: 'پرستار', status: 'active_verified', show_approximate_location: 1, public_latitude: 35.731,
  public_longitude: 51.531, available_from_text: 'در اولین فرصت', description: 'شرح فرصت',
  requirements_json: '["مدرک پرستاری","پایان طرح"]', published_at: '2026-08-26T12:00:00.000Z',
};

test('public job mapping exposes approximate coordinates only with explicit permission', () => {
  const visible = mapPublicJobRow(jobRow, new Date('2026-08-27T00:00:00.000Z'));
  assert.equal(visible?.latitude, 35.731);
  assert.equal(visible?.showApproximateLocation, true);

  const hidden = mapPublicJobRow({ ...jobRow, show_approximate_location: 0 });
  assert.equal(hidden?.latitude, undefined);
  assert.equal(hidden?.longitude, undefined);
  assert.equal(hidden?.showApproximateLocation, false);
});

test('public job mapping includes pending review and excludes non-public states', () => {
  assert.equal(mapPublicJobRow({ ...jobRow, status: 'published_pending_review', organization_verification_status: 'pending' })?.verified, false);
  assert.equal(mapPublicJobRow({ ...jobRow, status: 'paused' }), null);
  assert.equal(mapPublicJobRow({ ...jobRow, status: 'removed' }), null);
});

test('public job mapping reads structured requirements safely', () => {
  assert.deepEqual(mapPublicJobRow(jobRow)?.requirements, ['مدرک پرستاری', 'پایان طرح']);
  assert.deepEqual(mapPublicJobRow({ ...jobRow, requirements_json: 'not-json' })?.requirements, []);
});

test('share metadata is specific to the selected public job', () => {
  const metadata = buildPublicJobShareMetadata(PUBLIC_JOB_SEEDS[0]);
  assert.equal(metadata.title, 'پرستار بخش ICU در تهران');
  assert.match(metadata.description, /بیمارستان سپیدار/);
  assert.match(metadata.description, /شیفت چرخشی/);
});
