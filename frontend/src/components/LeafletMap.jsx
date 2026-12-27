import { useEffect, useRef } from "react";
import L from "leaflet";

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

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const Leaflet = window.L || L;
    const map = Leaflet.map(containerRef.current, {
      center: [center.lat, center.lng],
      zoom: 13,
      zoomControl: false,
    });

    Leaflet.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: "&copy; OpenStreetMap contributors",
      maxZoom: 19,
    }).addTo(map);

    Leaflet.control.zoom({ position: "bottomright" }).addTo(map);

    const layerGroup = Leaflet.layerGroup().addTo(map);
    mapRef.current = map;
    layersRef.current = layerGroup;

    setTimeout(() => map.invalidateSize(), 200);

    map.on("click", (e) => {
      if (onMapClick) onMapClick({ lat: e.latlng.lat, lng: e.latlng.lng });
    });

    return () => {
      map.remove();
      mapRef.current = null;
    };
  }, []);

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

    if (selectedRide?.polyline?.length >= 2) {
      const latlngs = selectedRide.polyline.map((p) => [p.lat, p.lng]);
      L.polyline(latlngs, {
        color: "#10b981",
        weight: 5,
        opacity: 0.88,
      }).addTo(layers);

      L.polyline(latlngs, {
        color: "#34d399",
        weight: 18,
        opacity: 0.12,
      }).addTo(layers);

      map.fitBounds(L.latLngBounds(latlngs), { padding: [45, 45], maxZoom: 14 });
    } else if (pickup && dropoff) {
      const bounds = L.latLngBounds([
        [pickup.lat, pickup.lng],
        [dropoff.lat, dropoff.lng],
      ]);
      map.fitBounds(bounds, { padding: [55, 55], maxZoom: 14 });
    } else if (center) {
      map.setView([center.lat, center.lng], 13);
    }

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
  }, [center, userLocation, pickup, dropoff, selectedRide, liveGps]);

  return <div ref={containerRef} className="h-full w-full rounded-2xl overflow-hidden" />;
}
