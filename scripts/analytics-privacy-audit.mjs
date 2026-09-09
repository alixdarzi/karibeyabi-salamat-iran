import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const source = readFileSync('lib/application/analytics.ts', 'utf8');
const forbiddenTransports = ['fetch(', 'XMLHttpRequest', 'sendBeacon', 'WebSocket', 'localStorage', 'sessionStorage', 'document.cookie'];
const forbiddenPayloadKeys = ['mobileE164:', 'phone:', 'email:', 'resume:', 'candidateId:', 'userId:', 'sessionId:', 'deviceId:', 'ipAddress:', 'latitude:', 'longitude:'];

for (const token of forbiddenTransports) assert.equal(source.includes(token), false, `Analytics preview must not use ${token}`);
for (const token of forbiddenPayloadKeys) assert.equal(source.includes(token), false, `Analytics payload must not expose ${token}`);
assert.match(source, /createMemoryAnalyticsSink\(\)/);
assert.match(source, /countsAsConfirmedHire/);
console.log(`Analytics privacy contracts passed: ${forbiddenTransports.length + forbiddenPayloadKeys.length + 2}`);
