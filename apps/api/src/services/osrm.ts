import { calculateFareCap, type LatLng, type RouteStepSummary, type StreetRouteResult, type VehicleType } from "@routeshare/shared";

const OSRM_BASE = process.env.OSRM_BASE_URL || "https://router.project-osrm.org";
const NOMINATIM_BASE = process.env.NOMINATIM_BASE_URL || "https://nominatim.openstreetmap.org";

const routeCache = new Map<string, { expiresAt: number; data: StreetRouteResult }>();
const geoSearchCache = new Map<string, { expiresAt: number; data: Array<{ name: string; lat: number; lng: number }> }>();

function cacheKey(origin: LatLng, dest: LatLng, profile: string): string {
  const r = (n: number) => n.toFixed(4);
  return `${profile}:${r(origin.lat)},${r(origin.lng)}->${r(dest.lat)},${r(dest.lng)}`;
}

async function fetchWithRetry(url: string, timeoutMs = 8000): Promise<Response> {
  let lastErr: unknown;
  for (let attempt = 0; attempt < 2; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const resp = await fetch(url, {
        signal: controller.signal,
        headers: { "User-Agent": "RouteShare-App/1.0" },
      });
      clearTimeout(timer);
      if (resp.ok) return resp;
      lastErr = new Error(`HTTP ${resp.status}`);
    } catch (err) {
      clearTimeout(timer);
      lastErr = err;
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error("Road routing temporarily unavailable");
}

/**
 * Fetches full road-following OSRM GeoJSON geometry (overview=full, steps=true).
 * Never draws straight lines: throws if OSRM is unreachable after retry.
 */
export async function fetchStrictStreetRoute(params: {
  origin: LatLng;
  destination: LatLng;
  vehicleType?: VehicleType;
  seats?: number;
  profile?: "driving" | "foot";
}): Promise<StreetRouteResult> {
  const { origin, destination, vehicleType = "car", seats = 1, profile = "driving" } = params;
  const key = cacheKey(origin, destination, profile);
  const cached = routeCache.get(key);
  if (cached && Date.now() < cached.expiresAt) {
    return {
      ...cached.data,
      fareCap: calculateFareCap(cached.data.distanceKm, vehicleType, seats),
      source: "osrm-cache",
    };
  }

  const osrmProfile = profile === "foot" ? "foot" : "driving";
  const url = `${OSRM_BASE}/route/v1/${osrmProfile}/${origin.lng},${origin.lat};${destination.lng},${destination.lat}?overview=full&geometries=geojson&steps=true`;

  const resp = await fetchWithRetry(url, 9000);
  const json = (await resp.json()) as {
    routes?: Array<{
      distance: number;
      duration: number;
      geometry?: { type: string; coordinates: [number, number][] };
      legs?: Array<{
        steps?: Array<{
          name?: string;
          distance: number;
          duration: number;
          maneuver?: { type?: string; modifier?: string };
        }>;
      }>;
    }>;
  };

  const route = json.routes?.[0];
  if (!route?.geometry?.coordinates || route.geometry.coordinates.length < 2) {
    throw new Error("Road routing temporarily unavailable — no street geometry returned");
  }

  const distanceKm = Number(Math.max(0.4, route.distance / 1000).toFixed(2));
  const durationMin = Math.max(1, Math.round(route.duration / 60));
  const steps: RouteStepSummary[] = [];

  for (const leg of route.legs || []) {
    for (const st of leg.steps || []) {
      const action = [st.maneuver?.type, st.maneuver?.modifier].filter(Boolean).join(" ");
      steps.push({
        instruction: action ? `${action}${st.name ? ` onto ${st.name}` : ""}` : st.name || "Continue",
        streetName: st.name || "Unnamed street",
        distanceMeters: Math.round(st.distance),
        durationSeconds: Math.round(st.duration),
      });
    }
  }

  const result: StreetRouteResult = {
    polyline: {
      type: "LineString",
      coordinates: route.geometry.coordinates,
    },
    distanceKm,
    durationMin,
    steps: steps.slice(0, 40),
    fareCap: calculateFareCap(distanceKm, vehicleType, seats),
    source: "osrm",
  };

  routeCache.set(key, { expiresAt: Date.now() + 1000 * 60 * 30, data: result });
  return result;
}

export async function searchNominatimPlaces(query: string) {
  const clean = query.trim().toLowerCase();
  if (clean.length < 2) return [];

  const cached = geoSearchCache.get(clean);
  if (cached && Date.now() < cached.expiresAt) return cached.data;

  const url = `${NOMINATIM_BASE}/search?format=json&countrycodes=in&limit=6&q=${encodeURIComponent(
    `${query}, India`
  )}`;
  const resp = await fetchWithRetry(url, 6000);
  const raw = (await resp.json()) as Array<{ display_name: string; lat: string; lon: string }>;
  const places = raw.map((item) => ({
    name: item.display_name.split(",").slice(0, 3).join(", "),
    lat: Number(item.lat),
    lng: Number(item.lon),
  }));

  geoSearchCache.set(clean, { expiresAt: Date.now() + 1000 * 60 * 60, data: places });
  return places;
}
