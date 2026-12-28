import { useEffect, useRef } from "react";
import * as LModule from "leaflet";

/**
 * Interactive Leaflet Map Component
 * Uses bundled Leaflet 2.0 (window.L) with ES module fallback, ResizeObserver auto-invalidation,
 * Dark & Light tile layers, OSRM street polylines, and live GPS markers.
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
    const Leaflet = window.L || LModule;
    if (!containerRef.current || mapRef.current || !Leaflet) return;

    const MapClass = Leaflet.LeafletMap || Leaflet.Map || Leaflet.map;
    const TileClass = Leaflet.TileLayer || Leaflet.tileLayer;
    const ZoomClass = Leaflet.ZoomControl || Leaflet.control?.zoom;
    const LayerGroupClass = Leaflet.LayerGroup || Leaflet.layerGroup;

    const map = typeof MapClass === "function" && MapClass.prototype?.setView
      ? new MapClass(containerRef.current, {
          center: [center.lat, center.lng],
          zoom: 11,
          zoomControl: false,
        })
      : Leaflet.map(containerRef.current, {
          center: [center.lat, center.lng],
          zoom: 11,
          zoomControl: false,
        });

    const tileUrl =
      theme === "dark"
        ? "https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png"
        : "https://tile.openstreetmap.org/{z}/{x}/{y}.png";

    const tile =
      typeof TileClass === "function" && TileClass.prototype?.addTo
        ? new TileClass(tileUrl, { attribution: "&copy; OpenStreetMap contributors", maxZoom: 19 })
        : Leaflet.tileLayer(tileUrl, { attribution: "&copy; OpenStreetMap contributors", maxZoom: 19 });
    tile.addTo(map);

    if (ZoomClass && ZoomClass.prototype?.addTo) {
      new ZoomClass({ position: "bottomright" }).addTo(map);
    }

    const layerGroup =
      typeof LayerGroupClass === "function" && LayerGroupClass.prototype?.addTo
        ? new LayerGroupClass().addTo(map)
        : Leaflet.layerGroup().addTo(map);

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
      } catch {
        // ignore during unmount
      }
    });
    ro.observe(containerRef.current);
    setTimeout(() => {
      try {
        map.invalidateSize();
      } catch {}
    }, 200);

    return () => {
      ro.disconnect();
      map.remove();
      mapRef.current = null;
      tileRef.current = null;
      layersRef.current = null;
    };
  }, []);

  // Pan map immediately whenever user explicitly changes center (e.g. District selector or GPS)
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !center) return;
    try {
      map.setView([center.lat, center.lng], 12);
    } catch {}
  }, [center]);

  // Switch tile layer cleanly when theme toggles
  useEffect(() => {
    const Leaflet = window.L || LModule;
    const map = mapRef.current;
    if (!map || !Leaflet) return;
    if (tileRef.current) {
      try {
        map.removeLayer(tileRef.current);
      } catch {}
    }
    const tileUrl =
      theme === "dark"
        ? "https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png"
        : "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
    const TileClass = Leaflet.TileLayer || Leaflet.tileLayer;
    const tile =
      typeof TileClass === "function" && TileClass.prototype?.addTo
        ? new TileClass(tileUrl, { attribution: "&copy; OpenStreetMap contributors", maxZoom: 19 })
        : Leaflet.tileLayer(tileUrl, { attribution: "&copy; OpenStreetMap contributors", maxZoom: 19 });
    tile.addTo(map);
    tileRef.current = tile;
  }, [theme]);

  useEffect(() => {
    const Leaflet = window.L || LModule;
    const map = mapRef.current;
    const layers = layersRef.current;
    if (!map || !layers || !Leaflet) return;

    layers.clearLayers();

    const makeCircle = (latlng, opts) =>
      Leaflet.CircleMarker?.prototype?.addTo
        ? new Leaflet.CircleMarker(latlng, opts)
        : Leaflet.circleMarker(latlng, opts);

    const makePoly = (latlngs, opts) =>
      Leaflet.Polyline?.prototype?.addTo
        ? new Leaflet.Polyline(latlngs, opts)
        : Leaflet.polyline(latlngs, opts);

    if (userLocation) {
      makeCircle([userLocation.lat, userLocation.lng], {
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
      makeCircle([pickup.lat, pickup.lng], {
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
      makeCircle([dropoff.lat, dropoff.lng], {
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
      makePoly(userLatLngs, {
        color: "#38bdf8",
        weight: 4,
        dashArray: "8, 8",
        opacity: 0.85,
      }).addTo(layers);
    }

    try {
      if (selectedRide?.polyline?.length >= 2) {
        const latlngs = selectedRide.polyline.map((p) => [p.lat, p.lng]);
        makePoly(latlngs, {
          color: "#10b981",
          weight: 5,
          opacity: 0.92,
        }).addTo(layers);

        makePoly(latlngs, {
          color: "#34d399",
          weight: 20,
          opacity: 0.14,
        }).addTo(layers);

        const bounds = Leaflet.LatLngBounds
          ? new Leaflet.LatLngBounds(latlngs)
          : Leaflet.latLngBounds(latlngs);
        map.fitBounds(bounds, { padding: [45, 45], maxZoom: 13 });
      } else if (pickup && dropoff && (pickup.lat !== dropoff.lat || pickup.lng !== dropoff.lng)) {
        const pts = [
          [pickup.lat, pickup.lng],
          [dropoff.lat, dropoff.lng],
        ];
        const bounds = Leaflet.LatLngBounds
          ? new Leaflet.LatLngBounds(pts)
          : Leaflet.latLngBounds(pts);
        map.fitBounds(bounds, { padding: [55, 55], maxZoom: 13 });
      }
    } catch {
      // Safe fallback if bounds are degenerate
    }

    if (liveGps) {
      makeCircle([liveGps.lat, liveGps.lng], {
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
