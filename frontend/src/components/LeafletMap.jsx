import { useEffect, useRef } from "react";

/**
 * Interactive Leaflet 2.0 Map Component (from https://github.com/Leaflet/Leaflet)
 * Uses Leaflet 2.0 class API: LeafletMap, TileLayer, ZoomControl, LayerGroup, CircleMarker, Polyline, LatLngBounds
 */
export default function LeafletMap({
  center,
  userLocation,
  pickup,
  dropoff,
  selectedRide,
  liveGps,
  onMapClick,
}) {
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const layersRef = useRef(null);
  const onMapClickRef = useRef(onMapClick);

  useEffect(() => {
    onMapClickRef.current = onMapClick;
  }, [onMapClick]);

  useEffect(() => {
    const Leaflet = window.L;
    if (!containerRef.current || mapRef.current || !Leaflet) return;

    const map = new Leaflet.LeafletMap(containerRef.current, {
      center: [center.lat, center.lng],
      zoom: 13,
      zoomControl: false,
    });

    new Leaflet.TileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: "&copy; OpenStreetMap contributors",
      maxZoom: 19,
    }).addTo(map);

    new Leaflet.ZoomControl({ position: "bottomright" }).addTo(map);

    const layerGroup = new Leaflet.LayerGroup().addTo(map);
    mapRef.current = map;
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
      layersRef.current = null;
    };
  }, []);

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

    if (selectedRide?.polyline?.length >= 2) {
      const latlngs = selectedRide.polyline.map((p) => [p.lat, p.lng]);
      new Leaflet.Polyline(latlngs, {
        color: "#10b981",
        weight: 5,
        opacity: 0.9,
      }).addTo(layers);

      new Leaflet.Polyline(latlngs, {
        color: "#34d399",
        weight: 18,
        opacity: 0.14,
      }).addTo(layers);

      map.fitBounds(new Leaflet.LatLngBounds(latlngs), { padding: [45, 45], maxZoom: 14 });
    } else if (pickup && dropoff) {
      const bounds = new Leaflet.LatLngBounds([
        [pickup.lat, pickup.lng],
        [dropoff.lat, dropoff.lng],
      ]);
      map.fitBounds(bounds, { padding: [55, 55], maxZoom: 14 });
    } else if (center) {
      map.setView([center.lat, center.lng], 13);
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
  }, [center, userLocation, pickup, dropoff, selectedRide, liveGps]);

  return (
    <div
      ref={containerRef}
      className="h-full w-full min-h-[380px] rounded-2xl overflow-hidden"
      style={{ minHeight: "380px" }}
    />
  );
}
