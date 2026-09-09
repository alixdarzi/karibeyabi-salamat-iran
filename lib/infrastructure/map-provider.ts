export type MapProviderName = 'preview-osm' | 'mapir';

export interface MapProviderEnvironment {
  MAP_PROVIDER?: string;
  MAPIR_API_KEY?: string;
}

export interface PublicMapLayer {
  url: string;
  attribution: string;
  minZoom: number;
  maxZoom: number;
}

export interface PublicMapConfiguration {
  provider: MapProviderName;
  mode: 'preview' | 'live';
  detailLayers: PublicMapLayer[];
  overviewLayers: PublicMapLayer[];
}

export interface MapProviderRuntime {
  providerName: MapProviderName;
  configured: boolean;
  apiKey?: string;
  publicConfiguration: PublicMapConfiguration;
}

const mapirLayer: PublicMapLayer = {
  url: '/api/v1/public/map-tiles/{z}/{x}/{y}',
  attribution: '&copy; <a href="https://map.ir/" target="_blank" rel="noreferrer">Map.ir</a> &copy; OpenStreetMap',
  minZoom: 4,
  maxZoom: 18,
};

const previewDetailLayer: PublicMapLayer = {
  url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
  attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a>',
  minZoom: 4,
  maxZoom: 19,
};

const previewOverviewLayers: PublicMapLayer[] = [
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
];

export const PREVIEW_MAP_CONFIGURATION: PublicMapConfiguration = {
  provider: 'preview-osm',
  mode: 'preview',
  detailLayers: [previewDetailLayer],
  overviewLayers: previewOverviewLayers,
};

export function createMapProviderRuntime(environment: MapProviderEnvironment): MapProviderRuntime {
  const requestedProvider = environment.MAP_PROVIDER?.trim().toLowerCase();
  const apiKey = environment.MAPIR_API_KEY?.trim();
  if (requestedProvider === 'mapir' && apiKey) {
    return {
      providerName: 'mapir',
      configured: true,
      apiKey,
      publicConfiguration: {
        provider: 'mapir',
        mode: 'live',
        detailLayers: [mapirLayer],
        overviewLayers: [mapirLayer],
      },
    };
  }
  return {
    providerName: 'preview-osm',
    configured: false,
    publicConfiguration: PREVIEW_MAP_CONFIGURATION,
  };
}

function tileToMercatorBounds(z: number, x: number, y: number): [number, number, number, number] {
  const world = 20037508.342789244;
  const tileSpan = (world * 2) / (2 ** z);
  const minX = -world + (x * tileSpan);
  const maxX = minX + tileSpan;
  const maxY = world - (y * tileSpan);
  const minY = maxY - tileSpan;
  return [minX, minY, maxX, maxY];
}

function tileToGeographicBounds(z: number, x: number, y: number): [number, number, number, number] {
  const n = 2 ** z;
  const lonWest = (x / n) * 360 - 180;
  const lonEast = ((x + 1) / n) * 360 - 180;
  const northRad = Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / n)));
  const southRad = Math.atan(Math.sinh(Math.PI * (1 - (2 * (y + 1)) / n)));
  return [lonWest, southRad * 180 / Math.PI, lonEast, northRad * 180 / Math.PI];
}

export function isValidIranMapTile(z: number, x: number, y: number): boolean {
  if (![z, x, y].every(Number.isInteger) || z < 4 || z > 18) return false;
  const limit = 2 ** z;
  if (x < 0 || y < 0 || x >= limit || y >= limit) return false;
  const [west, south, east, north] = tileToGeographicBounds(z, x, y);
  return east >= 42 && west <= 66 && north >= 23 && south <= 41.5;
}

export function buildMapirTileRequest(z: number, x: number, y: number): URL {
  if (!isValidIranMapTile(z, x, y)) throw new Error('invalid_map_tile');
  const [minX, minY, maxX, maxY] = tileToMercatorBounds(z, x, y);
  const url = new URL('https://map.ir/shiveh');
  url.search = new URLSearchParams({
    SERVICE: 'WMS',
    REQUEST: 'GetMap',
    VERSION: '1.1.1',
    LAYERS: 'Shiveh:Shiveh',
    STYLES: '',
    FORMAT: 'image/png',
    TRANSPARENT: 'false',
    SRS: 'EPSG:3857',
    WIDTH: '256',
    HEIGHT: '256',
    BBOX: [minX, minY, maxX, maxY].join(','),
  }).toString();
  return url;
}
