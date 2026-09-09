'use client';

import 'leaflet/dist/leaflet.css';
import { useEffect, useRef } from 'react';
import { loadMapConfiguration } from './map-provider-client';

export type RealMapPoint = {
  id: string;
  label: string;
  latitude: number;
  longitude: number;
  radius?: number;
};

type RealMapProps = {
  points: RealMapPoint[];
  selectedId?: string;
  ariaLabel: string;
  className?: string;
  onSelect?: (id: string) => void;
  onLocationChange?: (latitude: number, longitude: number) => void;
  compact?: boolean;
};

export default function RealMap({ points, selectedId, ariaLabel, className = '', onSelect, onLocationChange, compact = false }: RealMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const onSelectRef = useRef(onSelect);
  const onLocationChangeRef = useRef(onLocationChange);

  useEffect(() => { onSelectRef.current = onSelect; }, [onSelect]);
  useEffect(() => { onLocationChangeRef.current = onLocationChange; }, [onLocationChange]);

  useEffect(() => {
    if (!containerRef.current || !points.length) return;
    let disposed = false;
    let map: import('leaflet').Map | null = null;

    void Promise.all([import('leaflet'), loadMapConfiguration()]).then(([leafletModule, mapConfiguration]) => {
      if (disposed || !containerRef.current) return;
      const L = leafletModule.default;
      map = L.map(containerRef.current, {
        zoomControl: true,
        scrollWheelZoom: false,
        attributionControl: true,
      });

      mapConfiguration.detailLayers.forEach((layer) => {
        L.tileLayer(layer.url, {
          attribution: layer.attribution,
          minZoom: layer.minZoom,
          maxZoom: layer.maxZoom,
          noWrap: true,
        }).addTo(map!);
      });

      const bounds = L.latLngBounds([]);
      points.forEach((point) => {
        const selected = point.id === selectedId;
        const circle = L.circle([point.latitude, point.longitude], {
          radius: point.radius ?? (compact ? 700 : 1100),
          color: selected ? '#18866B' : '#246BCE',
          weight: selected ? 3 : 2,
          opacity: .9,
          fillColor: selected ? '#18866B' : '#246BCE',
          fillOpacity: selected ? .24 : .17,
        }).addTo(map!);
        circle.bindTooltip(point.label, { direction: 'top', className: 'health-map-tooltip' });
        if (onSelectRef.current) circle.on('click', () => onSelectRef.current?.(point.id));
        bounds.extend([point.latitude, point.longitude]);
      });

      if (points.length === 1) map.setView([points[0].latitude, points[0].longitude], compact ? 13 : 12);
      else map.fitBounds(bounds.pad(.18), { maxZoom: 11, padding: [28, 28] });

      if (onLocationChangeRef.current) {
        map.on('click', (event) => onLocationChangeRef.current?.(event.latlng.lat, event.latlng.lng));
      }

      window.setTimeout(() => map?.invalidateSize(), 0);
    });

    return () => {
      disposed = true;
      map?.remove();
    };
  }, [compact, points, selectedId]);

  return (
    <div className={`real-map ${compact ? 'compact' : ''} ${className}`.trim()}>
      <div ref={containerRef} className="real-map-canvas" role="region" aria-label={ariaLabel} />
      <span className="real-map-privacy">محدوده تقریبی است، نه نشانی دقیق</span>
      {onLocationChange && <span className="real-map-picker-hint">برای جابه‌جایی محدوده روی نقشه بزنید</span>}
    </div>
  );
}
