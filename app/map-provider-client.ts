import type { PublicMapConfiguration, PublicMapLayer } from '../lib/infrastructure/map-provider';

const fallback: PublicMapConfiguration = {
  provider: 'preview-osm',
  mode: 'preview',
  detailLayers: [{
    url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a>',
    minZoom: 4,
    maxZoom: 19,
  }],
  overviewLayers: [
    {
      url: 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}',
      attribution: 'Tiles &copy; Esri &mdash; Esri, DeLorme, NAVTEQ',
      minZoom: 4,
      maxZoom: 10,
    },
    {
      url: 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Reference/MapServer/tile/{z}/{y}/{x}',
      attribution: 'Labels &copy; Esri',
      minZoom: 4,
      maxZoom: 10,
    },
  ],
};

function isLayer(value: unknown): value is PublicMapLayer {
  if (!value || typeof value !== 'object') return false;
  const layer = value as Partial<PublicMapLayer>;
  return typeof layer.url === 'string'
    && layer.url.startsWith('/')
    && typeof layer.attribution === 'string'
    && Number.isInteger(layer.minZoom)
    && Number.isInteger(layer.maxZoom);
}

function isLiveConfiguration(value: unknown): value is PublicMapConfiguration {
  if (!value || typeof value !== 'object') return false;
  const configuration = value as Partial<PublicMapConfiguration>;
  return configuration.provider === 'mapir'
    && configuration.mode === 'live'
    && Array.isArray(configuration.detailLayers)
    && configuration.detailLayers.length === 1
    && configuration.detailLayers.every(isLayer)
    && Array.isArray(configuration.overviewLayers)
    && configuration.overviewLayers.length === 1
    && configuration.overviewLayers.every(isLayer);
}

export async function loadMapConfiguration(): Promise<PublicMapConfiguration> {
  try {
    const response = await fetch('/api/v1/public/map-configuration', {
      cache: 'no-store',
      headers: { Accept: 'application/json' },
    });
    if (!response.ok) return fallback;
    const value = await response.json() as unknown;
    return isLiveConfiguration(value) ? value : fallback;
  } catch {
    return fallback;
  }
}
