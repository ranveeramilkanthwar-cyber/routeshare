"use client";
import { useEffect, useRef } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import type { GeoJsonLineString, LatLng, TripType } from "@routeshare/shared";

export interface NearbyMapPin {
  id: string;
  lat: number;
  lng: number;
  label: string;
  tripType: TripType;
  isFree: boolean;
  pricePerSeatInr: number;
  pickupRoadKm: number;
  pickupRoadEstimated?: boolean;
  selected?: boolean;
}

interface RoadMapProps {
  center?: LatLng;
  userLocation?: LatLng | null;
  radiusKm?: number;
  nearbyPins?: NearbyMapPin[];
  driverRoadPolyline?: GeoJsonLineString | null;
  sharedSegmentPolyline?: GeoJsonLineString | null;
  passengerRoadPolyline?: GeoJsonLineString | null;
  walkingPolyline?: GeoJsonLineString | null;
  pickupPin?: LatLng | null;
  dropoffPin?: LatLng | null;
  liveGps?: LatLng | null;
  heightClass?: string;
  onMapClick?: (coords: LatLng) => void;
  onSelectPin?: (rideId: string) => void;
}

export default function RoadMap({
  center = { lat: 18.5204, lng: 73.8567 },
  userLocation,
  radiusKm,
  nearbyPins,
  driverRoadPolyline,
  sharedSegmentPolyline,
  passengerRoadPolyline,
  walkingPolyline,
  pickupPin,
  dropoffPin,
  liveGps,
  heightClass = "h-[380px] sm:h-[480px] lg:h-[600px]",
  onMapClick,
  onSelectPin,
}: RoadMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layersRef = useRef<L.LayerGroup | null>(null);
  const radiusCircleRef = useRef<L.Circle | null>(null);
  const clickRef = useRef(onMapClick);
  const selectPinRef = useRef(onSelectPin);
  const lastFitSigRef = useRef<string>("");

  useEffect(() => {
    clickRef.current = onMapClick;
  }, [onMapClick]);

  useEffect(() => {
    selectPinRef.current = onSelectPin;
  }, [onSelectPin]);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: [center.lat, center.lng],
      zoom: 13,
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
      radiusCircleRef.current = null;
    };
  }, []);

  // Animate radius ring smoothly when userLocation or radiusKm changes
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (userLocation && radiusKm && radiusKm > 0) {
      const meters = radiusKm * 1000;
      if (!radiusCircleRef.current) {
        radiusCircleRef.current = L.circle([userLocation.lat, userLocation.lng], {
          radius: meters,
          color: "#0F766E",
          weight: 2,
          dashArray: "6, 6",
          fillColor: "#14B8A6",
          fillOpacity: 0.1,
          interactive: false,
        }).addTo(map);
      } else {
        radiusCircleRef.current.setLatLng([userLocation.lat, userLocation.lng]);
        radiusCircleRef.current.setRadius(meters);
      }
    } else if (radiusCircleRef.current) {
      radiusCircleRef.current.remove();
      radiusCircleRef.current = null;
    }
  }, [userLocation?.lat, userLocation?.lng, radiusKm]);

  useEffect(() => {
    const map = mapRef.current;
    const layers = layersRef.current;
    if (!map || !layers) return;

    layers.clearLayers();
    const allPts: [number, number][] = [];

    const toLatLngs = (line?: GeoJsonLineString | null): [number, number][] =>
      line?.coordinates?.map(([lng, lat]) => [lat, lng]) || [];

    // 1. Driver's Full Road Route (#0F766E, dashed if shared segment differs cleanly)
    const driverPts = toLatLngs(driverRoadPolyline);
    const sharedPts = toLatLngs(sharedSegmentPolyline);
    const hasDistinctShared =
      sharedPts.length >= 2 && driverPts.length >= 2 && sharedPts.length < driverPts.length;

    if (driverPts.length >= 2) {
      L.polyline(driverPts, {
        color: "#0F766E",
        weight: hasDistinctShared ? 4 : 5,
        opacity: hasDistinctShared ? 0.52 : 0.9,
        dashArray: hasDistinctShared ? "6, 8" : undefined,
      }).addTo(layers);
      allPts.push(...driverPts);
    }

    // 2. Passenger's own OSRM road route (soft blue dashed reference)
    const passPts = toLatLngs(passengerRoadPolyline);
    if (passPts.length >= 2) {
      L.polyline(passPts, {
        color: "#0284C7",
        weight: 3.5,
        dashArray: "5, 6",
        opacity: 0.78,
      }).addTo(layers);
      allPts.push(...passPts);
    }

    // 3. Highlighted Shared Matched Road Segment (#16A34A thicker emerald)
    if (sharedPts.length >= 2) {
      L.polyline(sharedPts, {
        color: "#16A34A",
        weight: 6.5,
        opacity: 0.94,
      }).addTo(layers);
      allPts.push(...sharedPts);
    }

    // 4. Thin road-snapped access path from user location to nearest snapped pickup
    const accessPts = toLatLngs(walkingPolyline);
    if (accessPts.length >= 2) {
      L.polyline(accessPts, {
        color: "#D97706",
        weight: 3.5,
        dashArray: "3, 6",
        opacity: 0.92,
      }).addTo(layers);
      allPts.push(...accessPts);
    }

    // 5. Highlighted nearby ride pickup markers inside the active radius ring
    if (nearbyPins && nearbyPins.length > 0) {
      for (const pin of nearbyPins) {
        const marker = L.circleMarker([pin.lat, pin.lng], {
          radius: pin.selected ? 9 : 6,
          color: "#FFFFFF",
          fillColor: pin.selected ? "#16A34A" : pin.tripType === "intercity" ? "#7C3AED" : "#0F766E",
          fillOpacity: pin.selected ? 1 : 0.85,
          weight: pin.selected ? 3 : 2,
        }).addTo(layers);

        const distText = `${pin.pickupRoadEstimated ? "~" : ""}${pin.pickupRoadKm.toFixed(1)} km road${pin.pickupRoadEstimated ? " (est.)" : ""}`;
        const priceText = pin.isFree ? "FREE" : `₹${pin.pricePerSeatInr}`;
        marker.bindTooltip(`${pin.label} • ${distText} • ${priceText}`, { direction: "top" });
        marker.on("click", () => {
          if (selectPinRef.current) selectPinRef.current(pin.id);
        });
      }
    }

    // User location pin / pickup anchor
    const anchor = userLocation || pickupPin;
    if (anchor) {
      L.circleMarker([anchor.lat, anchor.lng], {
        radius: 15,
        color: "#0F766E",
        fillColor: "#14B8A6",
        fillOpacity: 0.2,
        weight: 1.5,
      }).addTo(layers);
      L.circleMarker([anchor.lat, anchor.lng], {
        radius: 7,
        color: "#FFFFFF",
        fillColor: "#0F766E",
        fillOpacity: 1,
        weight: 3,
      })
        .bindPopup(userLocation ? "Your Search Location" : "Pickup")
        .addTo(layers);
      allPts.push([anchor.lat, anchor.lng]);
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

    const fitSig = `${userLocation?.lat?.toFixed(4)}:${userLocation?.lng?.toFixed(4)}:${radiusKm}:${driverPts.length}:${driverPts[0]?.[0]?.toFixed(3)}:${passPts.length}:${dropoffPin?.lat?.toFixed(3)}`;
    if (fitSig !== lastFitSigRef.current) {
      lastFitSigRef.current = fitSig;
      try {
        if (radiusCircleRef.current && userLocation && !dropoffPin && driverPts.length === 0) {
          map.fitBounds(radiusCircleRef.current.getBounds(), { padding: [24, 24], maxZoom: 15 });
        } else if (driverPts.length > 0 && driverPts.length > 150 && radiusCircleRef.current && userLocation && !dropoffPin) {
          // Intercity radar view: keep active city ring framed nicely when scanning nearby hub departures
          map.fitBounds(radiusCircleRef.current.getBounds(), { padding: [36, 36], maxZoom: 14 });
        } else if (allPts.length >= 2) {
          map.fitBounds(L.latLngBounds(allPts), { padding: [44, 44], maxZoom: 15 });
        } else if (center) {
          map.setView([center.lat, center.lng], 13);
        }
      } catch {}
    }
  }, [
    center,
    userLocation,
    radiusKm,
    nearbyPins,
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
