import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import { gzipSync } from 'node:zlib';

const manifest = readFileSync('dist/server/__vite_rsc_assets_manifest.js', 'utf8');
const routeChunks = [...manifest.matchAll(/\/_next\/static\/chunks\/(page-[A-Za-z0-9_-]+\.js)/g)].map((match) => match[1]);
assert.ok(routeChunks.length > 0, 'No public page client chunk found in the build manifest');

const uniqueChunks = [...new Set(routeChunks)];
const measurements = uniqueChunks.map((file) => {
  const path = `dist/client/_next/static/chunks/${file}`;
  const bytes = readFileSync(path);
  return { file, raw: statSync(path).size, gzip: gzipSync(bytes).length };
});
const largest = measurements.sort((a, b) => b.raw - a.raw)[0];

assert.ok(largest.raw <= 50_000, `Public page chunk exceeds 50 KB raw: ${largest.raw} bytes`);
assert.ok(largest.gzip <= 16_000, `Public page chunk exceeds 16 KB gzip: ${largest.gzip} bytes`);
console.log(`Public page budget passed: ${largest.raw} B raw / ${largest.gzip} B gzip (${largest.file})`);
