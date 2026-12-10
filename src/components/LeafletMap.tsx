import L from 'leaflet';
import React, { useEffect, useRef } from 'react';
import type {
  Emergency,
  ReliefOrder,
  RoadReport,
  RouteCandidate,
  Supplier,
  Vehicle,
} from '../types/domain';

export interface MapLayerVisibility {
  emergencies?: boolean;
  suppliers?: boolean;
  vehicles?: boolean;
  roadReports?: boolean;
}

interface LeafletMapProps {
  emergencies: Emergency[];
  suppliers?: Supplier[];
  vehicles?: Vehicle[];
  orders?: ReliefOrder[];
  roadReports?: RoadReport[];
  routes?: RouteCandidate[];
  visibleLayers?: MapLayerVisibility;
  heightClass?: string;
  onMapClick?: (lat: number, lng: number) => void;
}

export function LeafletMap({
  emergencies,
  suppliers = [],
  vehicles = [],
  orders = [],
  roadReports = [],
  routes = [],
  visibleLayers,
  heightClass = 'h-96',
  onMapClick,
}: LeafletMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const initialCenter: [number, number] =
      emergencies.length > 0
        ? [emergencies[0].latitude, emergencies[0].longitude]
        : [20.2961, 85.8245];

    const map = L.map(containerRef.current, {
      center: initialCenter,
      zoom: 8,
      zoomControl: true,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 18,
    }).addTo(map);

    const group = L.layerGroup().addTo(map);
    mapRef.current = map;
    layerGroupRef.current = group;

    return () => {
      map.remove();
      mapRef.current = null;
      layerGroupRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const handler = (e: L.LeafletMouseEvent) => {
      if (onMapClick) {
        onMapClick(
          Number(e.latlng.lat.toFixed(4)),
          Number(e.latlng.lng.toFixed(4))
        );
      }
    };

    map.on('click', handler);
    return () => {
      map.off('click', handler);
    };
  }, [onMapClick]);

  useEffect(() => {
    const group = layerGroupRef.current;
    const map = mapRef.current;
    if (!group || !map) return;

    group.clearLayers();

    const showEmergencies = visibleLayers?.emergencies ?? true;
    const showSuppliers = visibleLayers?.suppliers ?? true;
    const showVehicles = visibleLayers?.vehicles ?? true;
    const showRoadReports = visibleLayers?.roadReports ?? true;

    // 1. Road block / hazard zones
    if (showRoadReports) {
      for (const report of roadReports.filter((r) => r.is_active)) {
        const color =
          report.severity === 'Blocked'
            ? '#DC2626'
            : report.severity === 'Hazardous'
            ? '#EA580C'
            : '#D97706';

        L.circle([report.latitude, report.longitude], {
          radius: report.radius_km * 1000,
          color,
          fillColor: color,
          fillOpacity: 0.18,
          weight: 2,
          dashArray: '4 4',
        })
          .bindPopup(
            `<div style="font-size:12px;"><strong>${report.severity}: ${report.road_name}</strong><br/>${report.description}</div>`
          )
          .addTo(group);
      }
    }

    // 2. Candidate / Recommended routes
    for (const route of routes) {
      const color =
        route.status === 'Recommended'
          ? '#16A34A'
          : route.status === 'Affected'
          ? '#EA580C'
          : '#DC2626';

      L.polyline(route.waypoints, {
        color,
        weight: route.status === 'Recommended' ? 4 : 3,
        opacity: route.status === 'Recommended' ? 0.9 : 0.7,
        dashArray: route.status === 'Recommended' ? undefined : '6 6',
      })
        .bindPopup(
          `<div style="font-size:12px;"><strong>${route.label}</strong> (${route.status})<br/>Distance: ${route.distance_km} km · Est: ${route.estimated_hours} hrs<br/><em>${route.disclaimer}</em></div>`
        )
        .addTo(group);
    }

    // 3. Suppliers & Warehouses
    if (showSuppliers) {
      for (const sup of suppliers) {
        const markerHtml = `<div style="width:14px;height:14px;background:${
          sup.is_warehouse ? '#0F172A' : '#1E40AF'
        };border:2px solid #fff;border-radius:2px;box-shadow:0 1px 3px rgba(0,0,0,0.4);"></div>`;
        L.marker([sup.latitude, sup.longitude], {
          icon: L.divIcon({
            html: markerHtml,
            className: '',
            iconSize: [14, 14],
            iconAnchor: [7, 7],
          }),
        })
          .bindPopup(
            `<div style="font-size:12px;"><strong>${sup.name}</strong><br/>${
              sup.is_warehouse ? 'Central Warehouse' : 'Regional Supplier'
            } · ${sup.status}<br/>${sup.location_name}</div>`
          )
          .addTo(group);
      }
    }

    // 4. Emergencies
    if (showEmergencies) {
      for (const em of emergencies) {
        const color =
          em.severity === 'Critical'
            ? '#DC2626'
            : em.severity === 'High'
            ? '#EA580C'
            : '#D97706';

        L.circleMarker([em.latitude, em.longitude], {
          radius: em.severity === 'Critical' ? 11 : 8,
          color: '#FFFFFF',
          weight: 2,
          fillColor: color,
          fillOpacity: 0.92,
        })
          .bindPopup(
            `<div style="font-size:12px;"><strong>${em.title}</strong><br/>${em.type} · Severity: ${em.severity} (${em.status})<br/>Affected: ${em.affected_population.toLocaleString()}<br/>${em.location_name}</div>`
          )
          .addTo(group);
      }
    }

    // 5. Delivery Destinations (for active orders)
    for (const order of orders.filter((o) => o.status !== 'Delivered')) {
      const markerHtml = `<div style="width:10px;height:10px;background:#16A34A;border:2px solid #fff;transform:rotate(45deg);box-shadow:0 1px 2px rgba(0,0,0,0.4);"></div>`;
      L.marker([order.destination_lat, order.destination_lng], {
        icon: L.divIcon({
          html: markerHtml,
          className: '',
          iconSize: [10, 10],
          iconAnchor: [5, 5],
        }),
      })
        .bindPopup(
          `<div style="font-size:12px;"><strong>Delivery Target: ${order.order_code}</strong><br/>${order.destination_name}<br/>Status: ${order.status}</div>`
        )
        .addTo(group);
    }

    // 6. Vehicles
    if (showVehicles) {
      for (const v of vehicles) {
        const bg =
          v.status === 'In Transit'
            ? '#16A34A'
            : v.status === 'Assigned'
            ? '#EA580C'
            : '#334155';
        const markerHtml = `<div style="padding:2px 5px;background:${bg};color:#fff;font-size:10px;font-weight:600;border-radius:3px;border:1px solid #fff;white-space:nowrap;box-shadow:0 1px 3px rgba(0,0,0,0.35);">${v.type.split(' ')[0]}</div>`;
        L.marker([v.latitude, v.longitude], {
          icon: L.divIcon({
            html: markerHtml,
            className: '',
            iconSize: [52, 20],
            iconAnchor: [26, 10],
          }),
        })
          .bindPopup(
            `<div style="font-size:12px;"><strong>${v.name}</strong> (${v.registration_number})<br/>Type: ${v.type} · Status: ${v.status}<br/>Location: ${v.current_location_name}</div>`
          )
          .addTo(group);
      }
    }
  }, [emergencies, suppliers, vehicles, orders, roadReports, routes, visibleLayers]);

  return (
    <div
      ref={containerRef}
      className={`w-full ${heightClass} rounded border border-slate-200 bg-slate-100 overflow-hidden`}
    />
  );
}
