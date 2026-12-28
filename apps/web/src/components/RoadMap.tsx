"use client";
import { useEffect, useRef } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import type { GeoJsonLineString, LatLng } from "@routeshare/shared";

interface RoadMapProps {
  center?: LatLng;
  driverRoadPolyline?: GeoJsonLineString | null;
  sharedSegmentPolyline?: GeoJsonLineString | null;
  passengerRoadPolyline?: GeoJsonLineString | null;
  walkingPolyline?: GeoJsonLineString | null;
  pickupPin?: LatLng | null;
  dropoffPin?: LatLng | null;
  liveGps?: LatLng | null;
  heightClass?: string;
  onMapClick?: (coords: LatLng) => void;
}

export default function RoadMap({
  center = { lat: 18.5308, lng: 73.8475 },
  driverRoadPolyline,
  sharedSegmentPolyline,
  passengerRoadPolyline,
  walkingPolyline,
  pickupPin,
  dropoffPin,
  liveGps,
  heightClass = "h-[380px] sm:h-[480px] lg:h-[580px]",
  onMapClick,
}: RoadMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layersRef = useRef<L.LayerGroup | null>(null);
  const clickRef = useRef(onMapClick);

  useEffect(() => {
    clickRef.current = onMapClick;
  }, [onMapClick]);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: [center.lat, center.lng],
      zoom: 12,
      zoomControl: false,
    });

    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: "&copy; OpenStreetMap contributors",
      maxZoom: 19,
    }).addTo(map);

    L.control.zoom({ position: "bottomright" }).addTo(map);
    const group = L.layerGroup().addTo(map);
    mapRef.current = map;
    layersRef.current = group;

    map.on("click", (e: L.LeafletMouseEvent) => {
      if (clickRef.current) {
        clickRef.current({ lat: e.latlng.lat, lng: e.latlng.lng });
      }
    });

    const ro = new ResizeObserver(() => {
      try {
        map.invalidateSize();
      } catch {}
    });
    ro.observe(containerRef.current);
    setTimeout(() => {
      try {
        map.invalidateSize();
      } catch {}
    }, 150);

    return () => {
      ro.disconnect();
      map.remove();
      mapRef.current = null;
      layersRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    const layers = layersRef.current;
    if (!map || !layers) return;

    layers.clearLayers();
    const allPts: [number, number][] = [];

    const toLatLngs = (line?: GeoJsonLineString | null): [number, number][] =>
      line?.coordinates?.map(([lng, lat]) => [lat, lng]) || [];

    // 1. Driver's Full Road Route (#0F766E, subtle dashed if shared segment is highlighted)
    const driverPts = toLatLngs(driverRoadPolyline);
    if (driverPts.length >= 2) {
      const hasHighlight = (sharedSegmentPolyline?.coordinates?.length || 0) >= 2;
      L.polyline(driverPts, {
        color: "#0F766E",
        weight: hasHighlight ? 4 : 5,
        opacity: hasHighlight ? 0.55 : 0.9,
        dashArray: hasHighlight ? "6, 8" : undefined,
      }).addTo(layers);
      allPts.push(...driverPts);
    }

    // 2. Passenger's own OSRM road route (soft blue dashed reference)
    const passPts = toLatLngs(passengerRoadPolyline);
    if (passPts.length >= 2) {
      L.polyline(passPts, {
        color: "#0284C7",
        weight: 3,
        dashArray: "5, 6",
        opacity: 0.75,
      }).addTo(layers);
      allPts.push(...passPts);
    }

    // 3. Highlighted Shared Matched Road Segment (#16A34A thicker emerald)
    const sharedPts = toLatLngs(sharedSegmentPolyline);
    if (sharedPts.length >= 2) {
      L.polyline(sharedPts, {
        color: "#16A34A",
        weight: 7,
        opacity: 0.95,
      }).addTo(layers);
      allPts.push(...sharedPts);
    }

    // 4. Optional thin walking-access path (OSRM foot profile)
    const walkPts = toLatLngs(walkingPolyline);
    if (walkPts.length >= 2) {
      L.polyline(walkPts, {
        color: "#D97706",
        weight: 3,
        dashArray: "2, 6",
        opacity: 0.9,
      }).addTo(layers);
    }

    if (pickupPin) {
      L.circleMarker([pickupPin.lat, pickupPin.lng], {
        radius: 8,
        color: "#FFFFFF",
        fillColor: "#0F766E",
        fillOpacity: 1,
        weight: 3,
      })
        .bindPopup("Pickup")
        .addTo(layers);
      allPts.push([pickupPin.lat, pickupPin.lng]);
    }

    if (dropoffPin) {
      L.circleMarker([dropoffPin.lat, dropoffPin.lng], {
        radius: 8,
        color: "#FFFFFF",
        fillColor: "#DC2626",
        fillOpacity: 1,
        weight: 3,
      })
        .bindPopup("Drop-off")
        .addTo(layers);
      allPts.push([dropoffPin.lat, dropoffPin.lng]);
    }

    if (liveGps) {
      L.circleMarker([liveGps.lat, liveGps.lng], {
        radius: 16,
        color: "#14B8A6",
        fillColor: "#14B8A6",
        fillOpacity: 0.22,
        weight: 1,
      }).addTo(layers);
      L.circleMarker([liveGps.lat, liveGps.lng], {
        radius: 7,
        color: "#FFFFFF",
        fillColor: "#0F766E",
        fillOpacity: 1,
        weight: 2.5,
      })
        .bindPopup("Live Vehicle GPS")
        .addTo(layers);
      allPts.push([liveGps.lat, liveGps.lng]);
    }

    try {
      if (allPts.length >= 2) {
        map.fitBounds(L.latLngBounds(allPts), { padding: [44, 44], maxZoom: 15 });
      } else if (center) {
        map.setView([center.lat, center.lng], 12);
      }
    } catch {}
  }, [
    center,
    driverRoadPolyline,
    sharedSegmentPolyline,
    passengerRoadPolyline,
    walkingPolyline,
    pickupPin,
    dropoffPin,
    liveGps,
  ]);

  return (
    <div
      ref={containerRef}
      className={`w-full rounded-2xl overflow-hidden border border-[var(--border-soft)] ${heightClass}`}
      style={{ minHeight: "340px" }}
    />
  );
}
