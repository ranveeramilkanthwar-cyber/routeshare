import { useEffect, useRef, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";

/**
 * Bulletproof Cross-Device Interactive Leaflet Map
 * - Uses official OpenStreetMap tiles (with automatic Carto fallback on tileerror)
 * - Uses CSS dark-tile filter for Dark Mode so tiles never depend on a blocked dark CDN
 * - Enforces explicit non-zero height & ResizeObserver invalidateSize()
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
  const [tileStatus, setTileStatus] = useState("osm");

  useEffect(() => {
    onMapClickRef.current = onMapClick;
  }, [onMapClick]);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const initLat = center?.lat ?? 19.076;
    const initLng = center?.lng ?? 74.5;

    const map = L.map(containerRef.current, {
      center: [initLat, initLng],
      zoom: pickup || dropoff ? 11 : 7,
      zoomControl: false,
    });

    const osmTile = L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: "&copy; OpenStreetMap contributors",
      maxZoom: 19,
    });

    let switchedToFallback = false;
    osmTile.on("tileerror", () => {
      if (switchedToFallback) return;
      switchedToFallback = true;
      setTileStatus("fallback");
      try {
        map.removeLayer(osmTile);
        const fallbackTile = L.tileLayer(
          "https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png",
          {
            attribution: "&copy; OpenStreetMap &copy; CARTO",
            maxZoom: 19,
          }
        ).addTo(map);
        tileRef.current = fallbackTile;
      } catch {}
    });

    osmTile.addTo(map);
    tileRef.current = osmTile;

    L.control.zoom({ position: "bottomright" }).addTo(map);

    const layerGroup = L.layerGroup().addTo(map);
    mapRef.current = map;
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

    const t1 = setTimeout(() => {
      try {
        map.invalidateSize();
      } catch {}
    }, 150);
    const t2 = setTimeout(() => {
      try {
        map.invalidateSize();
      } catch {}
    }, 600);

    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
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
      map.setView([center.lat, center.lng], pickup || dropoff ? 12 : 7);
    } catch {}
  }, [center]);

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
        .bindPopup(`Pickup: ${pickup.name || "Selected"}`)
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
        .bindPopup(`Drop-off: ${dropoff.name || "Selected"}`)
        .addTo(layers);
    }

    if (userRoutePolyline?.length >= 2) {
      const userLatLngs = userRoutePolyline.map((p) => [p.lat, p.lng]);
      L.polyline(userLatLngs, {
        color: "#38bdf8",
        weight: 4,
        dashArray: "8, 8",
        opacity: 0.9,
      }).addTo(layers);
    }

    try {
      if (selectedRide?.polyline?.length >= 2) {
        const latlngs = selectedRide.polyline.map((p) => [p.lat, p.lng]);
        L.polyline(latlngs, {
          color: "#10b981",
          weight: 5,
          opacity: 0.95,
        }).addTo(layers);

        L.polyline(latlngs, {
          color: "#34d399",
          weight: 20,
          opacity: 0.16,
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
    <div className={`relative w-full rounded-2xl overflow-hidden ${theme === "dark" ? "leaflet-dark-tiles" : ""}`}>
      <div
        ref={containerRef}
        className="w-full h-[380px] sm:h-[480px] lg:h-[600px] z-0"
        style={{ width: "100%", minHeight: "380px" }}
      />
      <span className="pointer-events-none absolute bottom-2 left-2 z-[400] rounded-md bg-slate-950/75 px-2 py-0.5 text-[10px] text-slate-300">
        {tileStatus === "osm" ? "OpenStreetMap Live" : "OSM Voyager Fallback"}
      </span>
    </div>
  );
}
