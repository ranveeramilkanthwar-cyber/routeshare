import { useEffect, useRef } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";

/**
 * Cross-device Interactive Leaflet Map
 * Uses bundled Leaflet + CSS directly via Vite so it works reliably on every mobile, tablet, and desktop browser.
 */
export default function LeafletMap({
  center,
  userLocation,
  pickup,
  dropoff,
  userRoutePolyline,
  selectedRide,
  liveGps,
  theme = "dark",
  onMapClick,
}) {
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const tileRef = useRef(null);
  const layersRef = useRef(null);
  const onMapClickRef = useRef(onMapClick);

  useEffect(() => {
    onMapClickRef.current = onMapClick;
  }, [onMapClick]);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: [center.lat, center.lng],
      zoom: 11,
      zoomControl: false,
    });

    const tileUrl =
      theme === "dark"
        ? "https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png"
        : "https://tile.openstreetmap.org/{z}/{x}/{y}.png";

    const tile = L.tileLayer(tileUrl, {
      attribution: "&copy; OpenStreetMap contributors",
      maxZoom: 19,
    }).addTo(map);

    L.control.zoom({ position: "bottomright" }).addTo(map);

    const layerGroup = L.layerGroup().addTo(map);
    mapRef.current = map;
    tileRef.current = tile;
    layersRef.current = layerGroup;

    map.on("click", (e) => {
      if (onMapClickRef.current && e?.latlng) {
        onMapClickRef.current({ lat: e.latlng.lat, lng: e.latlng.lng });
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
      tileRef.current = null;
      layersRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !center) return;
    try {
      map.setView([center.lat, center.lng], 12);
    } catch {}
  }, [center]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (tileRef.current) {
      try {
        map.removeLayer(tileRef.current);
      } catch {}
    }
    const tileUrl =
      theme === "dark"
        ? "https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png"
        : "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
    tileRef.current = L.tileLayer(tileUrl, {
      attribution: "&copy; OpenStreetMap contributors",
      maxZoom: 19,
    }).addTo(map);
  }, [theme]);

  useEffect(() => {
    const map = mapRef.current;
    const layers = layersRef.current;
    if (!map || !layers) return;

    layers.clearLayers();

    if (userLocation) {
      L.circleMarker([userLocation.lat, userLocation.lng], {
        radius: 9,
        color: "#38bdf8",
        fillColor: "#0ea5e9",
        fillOpacity: 0.9,
        weight: 3,
      })
        .bindPopup("Your Live GPS Location")
        .addTo(layers);
    }

    if (pickup) {
      L.circleMarker([pickup.lat, pickup.lng], {
        radius: 8,
        color: "#10b981",
        fillColor: "#10b981",
        fillOpacity: 0.95,
        weight: 2,
      })
        .bindPopup("Pickup Point")
        .addTo(layers);
    }

    if (dropoff) {
      L.circleMarker([dropoff.lat, dropoff.lng], {
        radius: 8,
        color: "#f43f5e",
        fillColor: "#f43f5e",
        fillOpacity: 0.95,
        weight: 2,
      })
        .bindPopup("Drop-off Point")
        .addTo(layers);
    }

    if (userRoutePolyline?.length >= 2) {
      const userLatLngs = userRoutePolyline.map((p) => [p.lat, p.lng]);
      L.polyline(userLatLngs, {
        color: "#38bdf8",
        weight: 4,
        dashArray: "8, 8",
        opacity: 0.85,
      }).addTo(layers);
    }

    try {
      if (selectedRide?.polyline?.length >= 2) {
        const latlngs = selectedRide.polyline.map((p) => [p.lat, p.lng]);
        L.polyline(latlngs, {
          color: "#10b981",
          weight: 5,
          opacity: 0.92,
        }).addTo(layers);

        L.polyline(latlngs, {
          color: "#34d399",
          weight: 20,
          opacity: 0.14,
        }).addTo(layers);

        map.fitBounds(L.latLngBounds(latlngs), { padding: [40, 40], maxZoom: 13 });
      } else if (pickup && dropoff && (pickup.lat !== dropoff.lat || pickup.lng !== dropoff.lng)) {
        map.fitBounds(
          L.latLngBounds([
            [pickup.lat, pickup.lng],
            [dropoff.lat, dropoff.lng],
          ]),
          { padding: [50, 50], maxZoom: 13 }
        );
      }
    } catch {}

    if (liveGps) {
      L.circleMarker([liveGps.lat, liveGps.lng], {
        radius: 10,
        color: "#fbbf24",
        fillColor: "#f59e0b",
        fillOpacity: 1,
        weight: 3,
      })
        .bindPopup("Live Vehicle GPS")
        .addTo(layers);
    }
  }, [center, userLocation, pickup, dropoff, userRoutePolyline, selectedRide, liveGps]);

  return (
    <div
      ref={containerRef}
      className="w-full h-[360px] sm:h-[460px] lg:h-[600px] rounded-2xl overflow-hidden relative z-0"
    />
  );
}
