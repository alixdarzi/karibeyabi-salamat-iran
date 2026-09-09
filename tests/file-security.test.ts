import assert from 'node:assert/strict';
import test from 'node:test';
import { buildPilotReadiness, inspectPrivateUploadSecurity } from '../lib/application/file-security-service.js';
import type { MalwareScanner } from '../lib/contracts/file-security.js';
import { PRIVATE_DATA_RETENTION_POLICY } from '../lib/domain/retention-policy.js';
import { createMalwareScannerRuntime, HttpMalwareScanner } from '../lib/infrastructure/http-malware-scanner.js';

const passivePdf = new TextEncoder().encode('%PDF-1.7\n1 0 obj\n<<>>\nendobj\n%%EOF');
const baseInput = {
  fileId: 'file-1',
  purpose: 'resume' as const,
  contentType: 'application/pdf',
  sha256: 'a'.repeat(64),
  bytes: passivePdf,
};

test('preview upload remains structural-only while pilot-required mode fails closed without a scanner', async () => {
  const preview = await inspectPrivateUploadSecurity({ ...baseInput, requireMalwareScan: false });
  assert.deepEqual(preview, { status: 'clean', scannerReference: 'pdf-structural-v1', assurance: 'structural' });

  const pilot = await inspectPrivateUploadSecurity({ ...baseInput, requireMalwareScan: true });
  assert.equal(pilot.status, 'failed');
  assert.equal(pilot.scannerReference, 'malware-provider-missing');
});

test('malware scanner verdict is combined with structural inspection and never bypassed when configured', async () => {
  const scanner = (verdict: 'clean' | 'blocked' | 'unavailable'): MalwareScanner => ({
    providerName: 'test-engine',
    scan: async () => ({ verdict, reference: `scan-${verdict}` }),
  });
  const clean = await inspectPrivateUploadSecurity({ ...baseInput, requireMalwareScan: true, scanner: scanner('clean') });
  assert.deepEqual(clean, {
    status: 'clean',
    scannerReference: 'pdf-structural-v1+test-engine:scan-clean',
    assurance: 'malware',
  });
  assert.equal((await inspectPrivateUploadSecurity({ ...baseInput, requireMalwareScan: false, scanner: scanner('blocked') })).status, 'blocked');
  assert.equal((await inspectPrivateUploadSecurity({ ...baseInput, requireMalwareScan: false, scanner: scanner('unavailable') })).status, 'failed');
});

test('active PDF content is blocked before bytes reach the malware provider', async () => {
  let scannerCalled = false;
  const result = await inspectPrivateUploadSecurity({
    ...baseInput,
    bytes: new TextEncoder().encode('%PDF-1.7\n/JavaScript\n%%EOF'),
    requireMalwareScan: true,
    scanner: { providerName: 'never', scan: async () => { scannerCalled = true; return { verdict: 'clean', reference: 'unexpected' }; } },
  });
  assert.equal(result.status, 'blocked');
  assert.equal(scannerCalled, false);
});

test('HTTP scanner requires HTTPS and validates a bounded provider response', async () => {
  assert.equal(createMalwareScannerRuntime({ MALWARE_SCAN_ENDPOINT: 'http://scanner.test', MALWARE_SCAN_TOKEN: 'secret', MALWARE_SCAN_REQUIRED: 'true' }).configured, false);
  const runtime = createMalwareScannerRuntime({ MALWARE_SCAN_ENDPOINT: 'https://scanner.test/scan', MALWARE_SCAN_TOKEN: 'secret', MALWARE_SCAN_PROVIDER: 'private-clamav', MALWARE_SCAN_REQUIRED: 'true' });
  assert.equal(runtime.configured, true);
  assert.equal(runtime.required, true);

  let authorization = '';
  const scanner = new HttpMalwareScanner('private-clamav', 'https://scanner.test/scan', 'top-secret', async (_input, init) => {
    authorization = new Headers(init?.headers).get('authorization') ?? '';
    return new Response(JSON.stringify({ verdict: 'clean', reference: 'job-42' }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  });
  const verdict = await scanner.scan(baseInput);
  assert.deepEqual(verdict, { verdict: 'clean', reference: 'job-42' });
  assert.equal(authorization, 'Bearer top-secret');
  assert.equal(JSON.stringify(verdict).includes('top-secret'), false);
});

test('pilot readiness lists blockers explicitly and treats SMS as deferred rather than silently ready', () => {
  const blocked = buildPilotReadiness({
    checkedAt: '2026-08-28T12:00:00.000Z',
    malwareScannerConfigured: false,
    malwareScanRequired: false,
    retentionPolicyApproved: false,
    mapProvider: 'preview-osm',
  });
  assert.equal(blocked.readyForPilot, false);
  assert.equal(blocked.blockingCount, 4);
  assert.equal(blocked.gates.find((gate) => gate.id === 'sms_provider')?.status, 'deferred');

  const ready = buildPilotReadiness({
    checkedAt: '2026-08-28T12:00:00.000Z',
    malwareScannerConfigured: true,
    malwareScanRequired: true,
    retentionPolicyApproved: true,
    securityReviewedAt: '2026-08-28',
    mapProvider: 'neshan',
    mapProviderReady: true,
  });
  assert.equal(ready.readyForPilot, true);
  assert.equal(ready.blockingCount, 0);
});

test('retention policy is draft and forbids age-only deletion of referenced files', () => {
  assert.equal(PRIVATE_DATA_RETENTION_POLICY.approved, false);
  assert.equal(PRIVATE_DATA_RETENTION_POLICY.accountRecoveryDays, 30);
  assert.ok(PRIVATE_DATA_RETENTION_POLICY.safeguards.some((item) => item.includes('must never be deleted by age alone')));
});
