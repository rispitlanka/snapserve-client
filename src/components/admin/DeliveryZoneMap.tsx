'use client';

import type { DeliveryPoint, DeliveryZone } from '@/lib/delivery';
import { useEffect } from 'react';
import {
  CircleMarker,
  MapContainer,
  Polygon,
  Polyline,
  TileLayer,
  useMap,
  useMapEvents,
} from 'react-leaflet';
import 'leaflet/dist/leaflet.css';

const SRI_LANKA_CENTER: [number, number] = [7.8731, 80.7718];
const SRI_LANKA_BOUNDS: [[number, number], [number, number]] = [
  [5.7, 79.4],
  [10.0, 82.1],
];

export const ZONE_COLORS = [
  '#2563eb',
  '#16a34a',
  '#d97706',
  '#dc2626',
  '#7c3aed',
  '#0891b2',
];

type DeliveryZoneMapProps = {
  restaurantLat: number | null;
  restaurantLng: number | null;
  zones: DeliveryZone[];
  selectedZoneId: string | null;
  draftPoints: DeliveryPoint[];
  clickMode: 'none' | 'pin' | 'draw';
  onMapClick: (lat: number, lng: number) => void;
  onSelectZone: (id: string) => void;
  onCloseDraft?: () => void;
};

function Recenter({
  lat,
  lng,
  zoom,
}: {
  lat: number;
  lng: number;
  zoom: number;
}) {
  const map = useMap();
  useEffect(() => {
    map.setView([lat, lng], zoom);
  }, [lat, lng, map, zoom]);
  return null;
}

function ClickHandler({
  enabled,
  onClick,
}: {
  enabled: boolean;
  onClick: (lat: number, lng: number) => void;
}) {
  useMapEvents({
    click(event) {
      if (!enabled) return;
      onClick(event.latlng.lat, event.latlng.lng);
    },
  });
  return null;
}

export default function DeliveryZoneMap({
  restaurantLat,
  restaurantLng,
  zones,
  selectedZoneId,
  draftPoints,
  clickMode,
  onMapClick,
  onSelectZone,
  onCloseDraft,
}: DeliveryZoneMapProps) {
  const hasPin = restaurantLat != null && restaurantLng != null;
  const center: [number, number] = hasPin
    ? [restaurantLat, restaurantLng]
    : SRI_LANKA_CENTER;

  return (
    <MapContainer
      center={center}
      zoom={hasPin ? 15 : 8}
      className="h-full w-full rounded-xl"
      style={{ height: '100%', width: '100%', minHeight: '28rem' }}
      maxBounds={SRI_LANKA_BOUNDS}
      maxBoundsViscosity={0.8}
      scrollWheelZoom
    >
      <TileLayer
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
        url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
      />
      {hasPin && clickMode !== 'draw' ? (
        <Recenter lat={restaurantLat} lng={restaurantLng} zoom={15} />
      ) : null}
      <ClickHandler enabled={clickMode !== 'none'} onClick={onMapClick} />

      {zones.map((zone, index) => {
        const color = ZONE_COLORS[index % ZONE_COLORS.length];
        const selected = zone.id === selectedZoneId;
        return (
          <Polygon
            key={zone.id}
            positions={zone.points.map((point) => [point.lat, point.lng])}
            pathOptions={{
              color,
              weight: selected ? 3 : 2,
              fillColor: color,
              fillOpacity: selected ? 0.35 : 0.18,
            }}
            eventHandlers={{
              click: (event) => {
                event.originalEvent.stopPropagation();
                onSelectZone(zone.id);
              },
            }}
          />
        );
      })}

      {draftPoints.length > 0 ? (
        <>
          {draftPoints.length >= 3 ? (
            <Polygon
              positions={draftPoints.map((point) => [point.lat, point.lng])}
              pathOptions={{
                color: '#111827',
                weight: 2,
                dashArray: '6 6',
                fillColor: '#111827',
                fillOpacity: 0.08,
              }}
            />
          ) : (
            <Polyline
              positions={draftPoints.map((point) => [point.lat, point.lng])}
              pathOptions={{ color: '#111827', weight: 2, dashArray: '6 6' }}
            />
          )}
          {draftPoints.map((point, index) => {
            const isStart = index === 0;
            const canClose = isStart && draftPoints.length >= 3;
            return (
              <CircleMarker
                key={`draft-${index}`}
                center={[point.lat, point.lng]}
                radius={canClose ? 10 : 7}
                pathOptions={{
                  color: canClose ? '#16a34a' : '#111827',
                  fillColor: canClose ? '#22c55e' : '#f8fafc',
                  fillOpacity: 1,
                  weight: canClose ? 3 : 2,
                }}
                eventHandlers={
                  canClose && onCloseDraft
                    ? {
                        click: (event) => {
                          event.originalEvent.stopPropagation();
                          onCloseDraft();
                        },
                      }
                    : undefined
                }
              />
            );
          })}
        </>
      ) : null}

      {hasPin ? (
        <CircleMarker
          center={[restaurantLat, restaurantLng]}
          radius={9}
          pathOptions={{
            color: '#b91c1c',
            fillColor: '#ef4444',
            fillOpacity: 1,
            weight: 2,
          }}
        />
      ) : null}
    </MapContainer>
  );
}
