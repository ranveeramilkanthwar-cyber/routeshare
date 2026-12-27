import { useEffect, useRef } from "react";

/**
 * Interactive Leaflet 2.0 Map Component (https://github.com/Leaflet/Leaflet)
 * Supports Dark & Light themes, OSRM route polylines, corridor buffer & live GPS.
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

  // Pan map immediately whenever user explicitly changes center (e.g. District selector or GPS)
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !center) return;
    map.setView([center.lat, center.lng], 12);
  }, [center]);

  useEffect(() => {
    const Leaflet = window.L;
    if (!containerRef.current || mapRef.current || !Leaflet) return;

    const map = new Leaflet.LeafletMap(containerRef.current, {
      center: [center.lat, center.lng],
      zoom: 10,
      zoomControl: false,
    });

    const tileUrl =
      theme === "dark"
        ? "https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png"
        : "https://tile.openstreetmap.org/{z}/{x}/{y}.png";

    const tile = new Leaflet.TileLayer(tileUrl, {
      attribution: "&copy; OpenStreetMap contributors",
      maxZoom: 19,
    }).addTo(map);

    new Leaflet.ZoomControl({ position: "bottomright" }).addTo(map);

    const layerGroup = new Leaflet.LayerGroup().addTo(map);
    mapRef.current = map;
    tileRef.current = tile;
    layersRef.current = layerGroup;

    map.on("click", (e) => {
      if (onMapClickRef.current && e?.latlng) {
        onMapClickRef.current({ lat: e.latlng.lat, lng: e.latlng.lng });
      }
    });

    setTimeout(() => map.invalidateSize(), 250);

    return () => {
      map.remove();
      mapRef.current = null;
      tileRef.current = null;
      layersRef.current = null;
    };
  }, []);

  // Switch tile layer cleanly when theme toggles
  useEffect(() => {
    const Leaflet = window.L;
    const map = mapRef.current;
    if (!map || !Leaflet) return;
    if (tileRef.current) {
      map.removeLayer(tileRef.current);
    }
    const tileUrl =
      theme === "dark"
        ? "https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png"
        : "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
    tileRef.current = new Leaflet.TileLayer(tileUrl, {
      attribution: "&copy; OpenStreetMap contributors",
      maxZoom: 19,
    }).addTo(map);
  }, [theme]);

  // Pan map immediately whenever user explicitly changes center (e.g. District selector or GPS)
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !center) return;
    map.setView([center.lat, center.lng], 12);
  }, [center]);

  useEffect(() => {
    const Leaflet = window.L;
    const map = mapRef.current;
    const layers = layersRef.current;
    if (!map || !layers || !Leaflet) return;

    layers.clearLayers();

    if (userLocation) {
      new Leaflet.CircleMarker([userLocation.lat, userLocation.lng], {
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
      new Leaflet.CircleMarker([pickup.lat, pickup.lng], {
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
      new Leaflet.CircleMarker([dropoff.lat, dropoff.lng], {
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
      new Leaflet.Polyline(userLatLngs, {
        color: "#38bdf8",
        weight: 4,
        dashArray: "8, 8",
        opacity: 0.85,
      }).addTo(layers);
    }

    if (selectedRide?.polyline?.length >= 2) {
      const latlngs = selectedRide.polyline.map((p) => [p.lat, p.lng]);
      new Leaflet.Polyline(latlngs, {
        color: "#10b981",
        weight: 5,
        opacity: 0.92,
      }).addTo(layers);

      new Leaflet.Polyline(latlngs, {
        color: "#34d399",
        weight: 20,
        opacity: 0.14,
      }).addTo(layers);

      map.fitBounds(new Leaflet.LatLngBounds(latlngs), { padding: [45, 45], maxZoom: 13 });
    } else if (pickup && dropoff) {
      const bounds = new Leaflet.LatLngBounds([
        [pickup.lat, pickup.lng],
        [dropoff.lat, dropoff.lng],
      ]);
      map.fitBounds(bounds, { padding: [55, 55], maxZoom: 13 });
    } else if (center) {
      map.setView([center.lat, center.lng], 10);
    }

    if (liveGps) {
      new Leaflet.CircleMarker([liveGps.lat, liveGps.lng], {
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
      className="w-full h-[480px] lg:h-[640px] rounded-2xl overflow-hidden relative z-0"
      style={{ width: "100%", height: "540px" }}
    />
  );
}
