import assert from 'node:assert/strict';
import test from 'node:test';
import {
  clearPreviewAnalytics,
  createMemoryAnalyticsSink,
  createProductAnalyticsEvent,
  previewAnalyticsSnapshot,
  recordConfirmedHire,
  recordProductEvent,
} from '../lib/application/analytics.js';

test('analytics event keeps only allowlisted low-cardinality product context', () => {
  const event = createProductAnalyticsEvent('job_viewed', { jobRef: 'icu', surface: 'results_list' }, '2026-08-27T10:00:00.000Z');
  assert.deepEqual(event, {
    name: 'job_viewed',
    schemaVersion: 1,
    occurredAt: '2026-08-27T10:00:00.000Z',
    properties: { jobRef: 'icu', surface: 'results_list' },
  });
});

test('analytics rejects extra personal fields and unsafe references at runtime', () => {
  assert.throws(() => createProductAnalyticsEvent('job_viewed', {
    jobRef: 'icu',
    surface: 'results_list',
    mobileE164: '+989121234567',
  } as never), /blocked properties/);
  assert.throws(() => createProductAnalyticsEvent('application_completed', {
    jobRef: 'sara@example.com',
    surface: 'results_list',
  }), /non-personal slug/);
});

test('preview analytics remains memory-only and bounded', () => {
  const sink = createMemoryAnalyticsSink(2);
  sink.record(createProductAnalyticsEvent('job_viewed', { jobRef: 'icu', surface: 'results_list' }));
  sink.record(createProductAnalyticsEvent('application_started', { jobRef: 'icu', surface: 'results_list' }));
  sink.record(createProductAnalyticsEvent('application_completed', { jobRef: 'icu', surface: 'results_list' }));
  assert.deepEqual(sink.snapshot().map((event) => event.name), ['application_started', 'application_completed']);
});

test('confirmed hire is recorded only after employer selection and candidate confirmation', () => {
  clearPreviewAnalytics();
  assert.equal(recordConfirmedHire({ jobRef: 'icu', applicationStatus: 'selected', candidateConfirmation: 'pending_candidate' }), false);
  assert.equal(recordConfirmedHire({ jobRef: 'icu', applicationStatus: 'under_review', candidateConfirmation: 'confirmed' }), false);
  assert.equal(recordConfirmedHire({ jobRef: 'icu', applicationStatus: 'selected', candidateConfirmation: 'confirmed' }), true);
  assert.deepEqual(previewAnalyticsSnapshot().map((event) => event.name), ['confirmed_hire']);
  clearPreviewAnalytics();
});

test('core funnel events are accepted without user, device, or session identifiers', () => {
  clearPreviewAnalytics();
  recordProductEvent('application_started', { jobRef: 'lab', surface: 'job_detail_page' });
  recordProductEvent('application_completed', { jobRef: 'lab', surface: 'job_detail_page' });
  recordProductEvent('applicant_viewed', { jobRef: 'lab', stage: 'new' });
  recordProductEvent('interview_proposed', { jobRef: 'lab' });
  recordProductEvent('interview_scheduled', { jobRef: 'lab' });
  const serialized = JSON.stringify(previewAnalyticsSnapshot());
  assert.doesNotMatch(serialized, /mobile|phone|email|resume|candidateId|userId|sessionId|deviceId|latitude|longitude/i);
  clearPreviewAnalytics();
});
