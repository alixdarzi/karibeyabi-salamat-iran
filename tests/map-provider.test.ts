import assert from 'node:assert/strict';
import test from 'node:test';
import { buildMapirTileRequest, createMapProviderRuntime, isValidIranMapTile } from '../lib/infrastructure/map-provider.js';

test('map provider stays in preview mode until both provider and secret exist', () => {
  assert.equal(createMapProviderRuntime({}).configured, false);
  assert.equal(createMapProviderRuntime({ MAP_PROVIDER: 'mapir' }).configured, false);
  assert.equal(createMapProviderRuntime({ MAP_PROVIDER: 'unknown', MAPIR_API_KEY: 'secret' }).configured, false);
});

test('public map configuration never contains the provider secret', () => {
  const runtime = createMapProviderRuntime({ MAP_PROVIDER: 'mapir', MAPIR_API_KEY: 'top-secret' });
  assert.equal(runtime.configured, true);
  assert.equal(runtime.providerName, 'mapir');
  assert.equal(runtime.publicConfiguration.mode, 'live');
  assert.equal(JSON.stringify(runtime.publicConfiguration).includes('top-secret'), false);
  assert.equal(runtime.publicConfiguration.detailLayers[0].url.startsWith('/api/v1/public/map-tiles/'), true);
});

test('tile proxy only accepts integer tiles intersecting the Iran envelope', () => {
  assert.equal(isValidIranMapTile(6, 40, 25), true);
  assert.equal(isValidIranMapTile(6, 10, 20), false);
  assert.equal(isValidIranMapTile(3, 5, 3), false);
  assert.equal(isValidIranMapTile(10, 700.5, 400), false);
});

test('mapir request is fixed to the allowlisted HTTPS WMS endpoint', () => {
  const url = buildMapirTileRequest(6, 40, 25);
  assert.equal(url.origin, 'https://map.ir');
  assert.equal(url.pathname, '/shiveh');
  assert.equal(url.searchParams.get('LAYERS'), 'Shiveh:Shiveh');
  assert.equal(url.searchParams.get('SRS'), 'EPSG:3857');
  assert.equal(url.searchParams.get('WIDTH'), '256');
  assert.equal(url.searchParams.has('x-api-key'), false);
});
