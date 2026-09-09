'use client';

import 'leaflet/dist/leaflet.css';
import { useEffect, useMemo, useRef, useState } from 'react';
import { loadMapConfiguration } from './map-provider-client';

type ListingFilter = 'all' | 'jobs' | 'equipment' | 'spaces';

type CityListingCounts = {
  jobs: number;
  equipment: number;
  spaces: number;
};

type CityZone = {
  name: string;
  latitude: number;
  longitude: number;
  weight: number;
};

type CityAggregate = {
  id: string;
  name: string;
  province: string;
  latitude: number;
  longitude: number;
  counts: CityListingCounts;
  zones: CityZone[];
};

type ListingCountsApiResponse = {
  source: 'demo_seed' | 'demo_fallback' | 'live';
  counts: Array<{
    cityId: string;
    cityName: string;
    provinceName: string;
    latitude: number;
    longitude: number;
    jobs: number;
    equipment: number;
    spaces: number;
  }>;
};

type LeafletMarkerApi = Pick<typeof import('leaflet'), 'divIcon' | 'marker'>;

const iranCenter: [number, number] = [32.35, 53.68];
const iranPanBounds: [[number, number], [number, number]] = [[23.8, 42.5], [40.7, 65.5]];

const cities: CityAggregate[] = [
  {
    id: 'tehran', name: 'تهران', province: 'استان تهران', latitude: 35.7219, longitude: 51.3347,
    counts: { jobs: 132, equipment: 29, spaces: 23 },
    zones: [
      { name: 'مرکز و ولیعصر', latitude: 35.711, longitude: 51.408, weight: .27 },
      { name: 'شمال و تجریش', latitude: 35.801, longitude: 51.429, weight: .23 },
      { name: 'شرق و تهرانپارس', latitude: 35.735, longitude: 51.532, weight: .2 },
      { name: 'غرب و صادقیه', latitude: 35.721, longitude: 51.337, weight: .18 },
      { name: 'جنوب و نازی‌آباد', latitude: 35.64, longitude: 51.405, weight: .12 },
    ],
  },
  {
    id: 'mashhad', name: 'مشهد', province: 'خراسان رضوی', latitude: 36.2972, longitude: 59.6067,
    counts: { jobs: 56, equipment: 12, spaces: 8 },
    zones: [
      { name: 'سجاد و احمدآباد', latitude: 36.315, longitude: 59.554, weight: .38 },
      { name: 'مرکز شهر', latitude: 36.288, longitude: 59.614, weight: .34 },
      { name: 'قاسم‌آباد', latitude: 36.351, longitude: 59.525, weight: .28 },
    ],
  },
  {
    id: 'isfahan', name: 'اصفهان', province: 'استان اصفهان', latitude: 32.6546, longitude: 51.668,
    counts: { jobs: 45, equipment: 10, spaces: 8 },
    zones: [
      { name: 'مرکز و چهارباغ', latitude: 32.651, longitude: 51.67, weight: .42 },
      { name: 'مرداویج', latitude: 32.62, longitude: 51.665, weight: .31 },
      { name: 'خانه اصفهان', latitude: 32.687, longitude: 51.653, weight: .27 },
    ],
  },
  {
    id: 'shiraz', name: 'شیراز', province: 'استان فارس', latitude: 29.5918, longitude: 52.5837,
    counts: { jobs: 36, equipment: 8, spaces: 7 },
    zones: [
      { name: 'مرکز و زند', latitude: 29.613, longitude: 52.545, weight: .4 },
      { name: 'معالی‌آباد', latitude: 29.641, longitude: 52.475, weight: .34 },
      { name: 'قصردشت', latitude: 29.631, longitude: 52.51, weight: .26 },
    ],
  },
  {
    id: 'karaj', name: 'کرج', province: 'استان البرز', latitude: 35.8402, longitude: 50.9391,
    counts: { jobs: 31, equipment: 7, spaces: 5 },
    zones: [
      { name: 'جهانشهر', latitude: 35.835, longitude: 50.963, weight: .4 },
      { name: 'گوهردشت', latitude: 35.847, longitude: 50.885, weight: .34 },
      { name: 'مرکز کرج', latitude: 35.82, longitude: 50.951, weight: .26 },
    ],
  },
  {
    id: 'tabriz', name: 'تبریز', province: 'آذربایجان شرقی', latitude: 38.0801, longitude: 46.2919,
    counts: { jobs: 28, equipment: 6, spaces: 4 },
    zones: [
      { name: 'ولیعصر', latitude: 38.052, longitude: 46.365, weight: .4 },
      { name: 'مرکز تبریز', latitude: 38.074, longitude: 46.296, weight: .34 },
      { name: 'ائل‌گلی', latitude: 38.027, longitude: 46.366, weight: .26 },
    ],
  },
  {
    id: 'ahvaz', name: 'اهواز', province: 'استان خوزستان', latitude: 31.3183, longitude: 48.6706,
    counts: { jobs: 23, equipment: 5, spaces: 3 },
    zones: [
      { name: 'کیانپارس', latitude: 31.338, longitude: 48.657, weight: .43 },
      { name: 'مرکز اهواز', latitude: 31.32, longitude: 48.679, weight: .33 },
      { name: 'زیتون کارمندی', latitude: 31.309, longitude: 48.703, weight: .24 },
    ],
  },
  {
    id: 'rasht', name: 'رشت', province: 'استان گیلان', latitude: 37.2808, longitude: 49.5832,
    counts: { jobs: 18, equipment: 4, spaces: 3 },
    zones: [
      { name: 'گلسار', latitude: 37.311, longitude: 49.589, weight: .43 },
      { name: 'مرکز رشت', latitude: 37.276, longitude: 49.584, weight: .34 },
      { name: 'منظریه', latitude: 37.294, longitude: 49.604, weight: .23 },
    ],
  },
  {
    id: 'qom', name: 'قم', province: 'استان قم', latitude: 34.6416, longitude: 50.8746,
    counts: { jobs: 15, equipment: 3, spaces: 2 },
    zones: [
      { name: 'سالاریه', latitude: 34.62, longitude: 50.86, weight: .42 },
      { name: 'مرکز قم', latitude: 34.644, longitude: 50.88, weight: .35 },
      { name: 'صفائیه', latitude: 34.606, longitude: 50.84, weight: .23 },
    ],
  },
  {
    id: 'kermanshah', name: 'کرمانشاه', province: 'استان کرمانشاه', latitude: 34.3142, longitude: 47.065,
    counts: { jobs: 13, equipment: 3, spaces: 2 },
    zones: [
      { name: 'مرکز کرمانشاه', latitude: 34.315, longitude: 47.066, weight: .43 },
      { name: 'فرهنگیان', latitude: 34.347, longitude: 47.102, weight: .33 },
      { name: 'طاق‌بستان', latitude: 34.383, longitude: 47.127, weight: .24 },
    ],
  },
];

const filters: { id: ListingFilter; label: string; shortLabel: string }[] = [
  { id: 'all', label: 'همه آگهی‌ها', shortLabel: 'همه' },
  { id: 'jobs', label: 'فرصت‌های شغلی', shortLabel: 'استخدام' },
  { id: 'equipment', label: 'تجهیزات', shortLabel: 'تجهیزات' },
  { id: 'spaces', label: 'فضاهای درمانی', shortLabel: 'فضاها' },
];

function countForFilter(city: CityAggregate, filter: ListingFilter) {
  if (filter === 'all') return city.counts.jobs + city.counts.equipment + city.counts.spaces;
  return city.counts[filter];
}

function distributeCount(total: number, zones: CityZone[]) {
  let assigned = 0;
  return zones.map((zone, index) => {
    const count = index === zones.length - 1 ? total - assigned : Math.round(total * zone.weight);
    assigned += count;
    return { ...zone, count: Math.max(0, count) };
  }).filter((zone) => zone.count > 0);
}

function formatNumber(value: number) {
  return value.toLocaleString('fa-IR');
}

function formatMarkerNumber(value: number) {
  return value.toLocaleString('en-US', { useGrouping: false });
}

export default function IranAggregateMap() {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<import('leaflet').Map | null>(null);
  const layerRef = useRef<import('leaflet').LayerGroup | null>(null);
  const leafletRef = useRef<LeafletMarkerApi | null>(null);
  const renderMarkersRef = useRef<() => void>(() => undefined);
  const filterRef = useRef<ListingFilter>('all');
  const selectedCityRef = useRef<string | null>(null);
  const overviewZoomRef = useRef(5.25);
  const [filter, setFilter] = useState<ListingFilter>('all');
  const [selectedCityId, setSelectedCityId] = useState<string | null>(null);
  const [zoomLevel, setZoomLevel] = useState(5.25);
  const [mapReady, setMapReady] = useState(false);
  const [countOverrides, setCountOverrides] = useState<Record<string, CityListingCounts>>({});
  const [countsSource, setCountsSource] = useState<'demo' | 'live'>('demo');

  const displayCities = useMemo(() => cities.map((city) => ({ ...city, counts: countOverrides[city.id] ?? city.counts })), [countOverrides]);
  const totalListings = useMemo(() => displayCities.reduce((sum, city) => sum + countForFilter(city, filter), 0), [displayCities, filter]);
  const selectedCity = displayCities.find((city) => city.id === selectedCityId);
  const totalBreakdown = useMemo(() => displayCities.reduce((totals, city) => ({ jobs: totals.jobs + city.counts.jobs, equipment: totals.equipment + city.counts.equipment, spaces: totals.spaces + city.counts.spaces }), { jobs: 0, equipment: 0, spaces: 0 }), [displayCities]);
  const rankedCities = useMemo(() => [...displayCities].sort((a, b) => countForFilter(b, filter) - countForFilter(a, filter)).slice(0, 5), [displayCities, filter]);

  useEffect(() => {
    let disposed = false;
    void fetch('/api/v1/public/listing-counts', { cache: 'no-store', headers: { Accept: 'application/json' } })
      .then((response) => response.ok ? response.json() as Promise<ListingCountsApiResponse> : Promise.reject(new Error('count endpoint unavailable')))
      .then((data) => {
        if (disposed || !Array.isArray(data.counts)) return;
        const knownIds = new Set(cities.map((city) => city.id));
        const next: Record<string, CityListingCounts> = {};
        data.counts.forEach((row) => {
          if (!knownIds.has(row.cityId)) return;
          if (![row.jobs, row.equipment, row.spaces].every((value) => Number.isInteger(value) && value >= 0)) return;
          next[row.cityId] = { jobs: row.jobs, equipment: row.equipment, spaces: row.spaces };
        });
        if (Object.keys(next).length) setCountOverrides(next);
        setCountsSource(data.source === 'live' ? 'live' : 'demo');
      })
      .catch(() => undefined);
    return () => { disposed = true; };
  }, []);

  useEffect(() => {
    if (!containerRef.current) return;
    let disposed = false;

    void Promise.all([import('leaflet'), loadMapConfiguration()]).then(([leafletModule, mapConfiguration]) => {
      if (disposed || !containerRef.current) return;
      const L = leafletModule.default;
      leafletRef.current = L;
      const overviewZoom = containerRef.current.clientWidth < 520 ? 4.55 : 5.25;
      overviewZoomRef.current = overviewZoom;
      const map = L.map(containerRef.current, {
        center: iranCenter,
        zoom: overviewZoom,
        minZoom: overviewZoom,
        maxZoom: 10,
        zoomSnap: .25,
        zoomControl: true,
        scrollWheelZoom: false,
        attributionControl: true,
        maxBounds: iranPanBounds,
        maxBoundsViscosity: 1,
        worldCopyJump: false,
      });

      mapConfiguration.overviewLayers.forEach((layer, index) => {
        L.tileLayer(layer.url, {
          attribution: layer.attribution,
          minZoom: layer.minZoom,
          maxZoom: layer.maxZoom,
          noWrap: true,
          bounds: [[22, 41], [42.5, 67]],
          ...(index > 0 ? { pane: 'overlayPane' } : {}),
        }).addTo(map);
      });

      layerRef.current = L.layerGroup().addTo(map);
      mapRef.current = map;
      map.on('zoomend', () => {
        setZoomLevel(map.getZoom());
        renderMarkersRef.current();
      });
      map.on('moveend', () => renderMarkersRef.current());
      window.setTimeout(() => map.invalidateSize(), 0);
      setMapReady(true);
    });

    return () => {
      disposed = true;
      mapRef.current?.remove();
      mapRef.current = null;
      layerRef.current = null;
      leafletRef.current = null;
    };
  }, []);

  useEffect(() => {
    filterRef.current = filter;
    selectedCityRef.current = selectedCityId;

    renderMarkersRef.current = () => {
      const L = leafletRef.current;
      const map = mapRef.current;
      const layer = layerRef.current;
      if (!L || !map || !layer) return;
      layer.clearLayers();
      const detailed = map.getZoom() >= 8;

      displayCities.forEach((city) => {
        const total = countForFilter(city, filterRef.current);
        if (!total) return;

        if (!detailed) {
          const size = Math.min(78, Math.max(44, 35 + Math.sqrt(total) * 3.1));
          const active = city.id === selectedCityRef.current;
          const icon = L.divIcon({
            className: 'aggregate-marker-shell',
            html: `<span class="aggregate-city-bubble${active ? ' active' : ''}" style="--bubble-size:${size}px"><strong>${formatMarkerNumber(total)}</strong><small>${city.name}</small></span>`,
            iconSize: [size, size],
            iconAnchor: [size / 2, size / 2],
          });
          const marker = L.marker([city.latitude, city.longitude], {
            icon,
            keyboard: true,
            riseOnHover: true,
            title: `${city.name}، ${formatNumber(total)} آگهی`,
          }).addTo(layer);
          marker.bindTooltip(`${city.name} · ${formatNumber(total)} آگهی`, { direction: 'top', className: 'health-map-tooltip' });
          marker.on('click', () => {
            setSelectedCityId(city.id);
            map.flyTo([city.latitude, city.longitude], 9.25, { duration: .65 });
          });
          return;
        }

        distributeCount(total, city.zones).forEach((zone) => {
          const size = Math.min(58, Math.max(34, 29 + Math.sqrt(zone.count) * 3));
          const icon = L.divIcon({
            className: 'aggregate-marker-shell',
            html: `<span class="aggregate-zone-bubble" style="--bubble-size:${size}px"><strong>${formatMarkerNumber(zone.count)}</strong></span>`,
            iconSize: [size, size],
            iconAnchor: [size / 2, size / 2],
          });
          const marker = L.marker([zone.latitude, zone.longitude], {
            icon,
            keyboard: true,
            riseOnHover: true,
            title: `${city.name}، ${zone.name}، ${formatNumber(zone.count)} آگهی`,
          }).addTo(layer);
          marker.bindTooltip(`<strong>${zone.name}</strong><br>${city.name} · ${formatNumber(zone.count)} آگهی`, { direction: 'top', className: 'health-map-tooltip' });
          marker.on('click', () => setSelectedCityId(city.id));
        });
      });
    };

    if (mapReady) renderMarkersRef.current();
  }, [displayCities, filter, mapReady, selectedCityId]);

  function chooseFilter(nextFilter: ListingFilter) {
    setFilter(nextFilter);
    setSelectedCityId(null);
    mapRef.current?.setView(iranCenter, overviewZoomRef.current, { animate: true });
  }

  function focusCity(city: CityAggregate) {
    setSelectedCityId(city.id);
    mapRef.current?.flyTo([city.latitude, city.longitude], 9.25, { duration: .65 });
  }

  function showAllIran() {
    setSelectedCityId(null);
    mapRef.current?.flyTo(iranCenter, overviewZoomRef.current, { duration: .65 });
  }

  return (
    <section className="section iran-coverage-section" id="iran-map" aria-labelledby="iran-map-title">
      <div className="section-head iran-map-heading">
        <div>
          <p className="section-kicker">تصویر کلی سراسر ایران</p>
          <h2 id="iran-map-title">آگهی‌های سلامت روی نقشه ایران</h2>
          <p>دایره بزرگ‌تر یعنی آگهی بیشتر؛ با انتخاب هر شهر یا بزرگ‌نمایی، پراکندگی آگهی‌ها در محدوده‌های آن شهر روشن‌تر می‌شود.</p>
        </div>
        <div className="iran-map-total" aria-live="polite">
          <strong>{formatNumber(totalListings)}</strong>
          <span>{filters.find((item) => item.id === filter)?.label} در {formatNumber(displayCities.length)} شهر</span>
          <small>{countsSource === 'live' ? 'آمار زنده آگهی‌های فعال' : 'داده نمونه نسخه نمایشی'}</small>
        </div>
      </div>

      <div className="iran-map-filter" role="tablist" aria-label="نوع آگهی روی نقشه">
        {filters.map((item) => (
          <button key={item.id} type="button" role="tab" aria-selected={filter === item.id} className={filter === item.id ? 'active' : ''} onClick={() => chooseFilter(item.id)}>
            <span className="wide-label">{item.label}</span><span className="short-label">{item.shortLabel}</span>
          </button>
        ))}
      </div>

      <div className="iran-map-layout">
        <div className="iran-map-stage">
          <div ref={containerRef} className="iran-aggregate-map" role="region" aria-label="نقشه تجمیعی و قابل بزرگ‌نمایی آگهی‌های سلامت ایران" />
          <div className="iran-map-legend" aria-hidden="true"><span className="legend-small" /><span className="legend-medium" /><span className="legend-large" /><strong>تعداد بیشتر</strong></div>
          <div className="iran-map-zoom-note">{zoomLevel < 8 ? 'یک شهر را انتخاب کنید تا تفکیک محله‌ای دیده شود' : 'نمای محله‌ای فعال است؛ برای بازگشت کوچک‌نمایی کنید'}</div>
          <button className="iran-map-reset" type="button" onClick={showAllIran}>نمای کل ایران</button>
        </div>

        <aside className="iran-map-summary" aria-label="خلاصه آگهی‌های شهرها">
          <div className="selected-city-summary">
            <span>شهر انتخاب‌شده</span>
            <h3>{selectedCity?.name ?? 'کل ایران'}</h3>
            <p>{selectedCity?.province ?? `${formatNumber(displayCities.length)} شهر دارای آگهی فعال`}</p>
            <strong>{formatNumber(selectedCity ? countForFilter(selectedCity, filter) : totalListings)} آگهی</strong>
            <div className="city-breakdown">
              <span><small>استخدام</small><b>{formatNumber(selectedCity?.counts.jobs ?? totalBreakdown.jobs)}</b></span>
              <span><small>تجهیزات</small><b>{formatNumber(selectedCity?.counts.equipment ?? totalBreakdown.equipment)}</b></span>
              <span><small>فضا</small><b>{formatNumber(selectedCity?.counts.spaces ?? totalBreakdown.spaces)}</b></span>
            </div>
          </div>
          <div className="top-city-list">
            <div><strong>شهرهای پرتراکم</strong><small>انتخاب برای بزرگ‌نمایی</small></div>
            {rankedCities.map((city, index) => (
              <button key={city.id} type="button" className={selectedCity?.id === city.id ? 'active' : ''} aria-pressed={selectedCity?.id === city.id} onClick={() => focusCity(city)}>
                <span>{formatNumber(index + 1)}</span><strong>{city.name}</strong><b>{formatNumber(countForFilter(city, filter))}</b>
              </button>
            ))}
          </div>
          <p className="aggregate-data-note">در نسخه عملیاتی، این تعداد مستقیماً از آگهی‌های فعال و تأییدشده کل سایت محاسبه می‌شود.</p>
        </aside>
      </div>
    </section>
  );
}
