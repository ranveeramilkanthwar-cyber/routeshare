import {
  calculateFareCap,
  haversineMeters,
  type LatLng,
  type RouteStepSummary,
  type StreetRouteResult,
  type VehicleType,
} from "@routeshare/shared";

const OSRM_BASE = process.env.OSRM_BASE_URL || "https://router.project-osrm.org";
const NOMINATIM_BASE = process.env.NOMINATIM_BASE_URL || "https://nominatim.openstreetmap.org";

const routeCache = new Map<string, { expiresAt: number; data: StreetRouteResult }>();
const geoSearchCache = new Map<string, { expiresAt: number; data: Array<{ name: string; lat: number; lng: number }> }>();
const tableDistanceCache = new Map<string, { expiresAt: number; roadKm: number }>();

function cacheKey(origin: LatLng, dest: LatLng, profile: string): string {
  const r = (n: number) => n.toFixed(4);
  return `${profile}:${r(origin.lat)},${r(origin.lng)}->${r(dest.lat)},${r(dest.lng)}`;
}

function tablePairKey(a: LatLng, b: LatLng): string {
  return `${a.lat.toFixed(3)},${a.lng.toFixed(3)}->${b.lat.toFixed(3)},${b.lng.toFixed(3)}`;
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

  const distanceKm = Number(Math.max(0.1, route.distance / 1000).toFixed(2));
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

/**
 * Computes exact OSRM road-network distances from `origin` to multiple snapped points
 * using OSRM's Table service (cached by rounded coords, chunks of 75, retries once).
 * Marks any unreachable fallback clearly as `{ estimated: true }`.
 */
export async function fetchOsrmRoadDistanceTable(
  origin: LatLng,
  destinations: LatLng[]
): Promise<Array<{ roadKm: number; estimated: boolean }>> {
  if (destinations.length === 0) return [];

  const now = Date.now();
  const output: Array<{ roadKm: number; estimated: boolean } | null> = destinations.map((dest) => {
    if (haversineMeters(origin, dest) < 35) {
      return { roadKm: 0, estimated: false };
    }
    const k = tablePairKey(origin, dest);
    const hit = tableDistanceCache.get(k);
    if (hit && now < hit.expiresAt) {
      return { roadKm: hit.roadKm, estimated: false };
    }
    return null;
  });

  // Deduplicate uncached destinations by rounded key
  const missingByKey = new Map<string, { dest: LatLng; indices: number[] }>();
  destinations.forEach((dest, idx) => {
    if (output[idx] !== null) return;
    const k = tablePairKey(origin, dest);
    const entry = missingByKey.get(k);
    if (entry) entry.indices.push(idx);
    else missingByKey.set(k, { dest, indices: [idx] });
  });

  const uniqueMissing = Array.from(missingByKey.entries());
  const CHUNK_SIZE = 75;

  for (let start = 0; start < uniqueMissing.length; start += CHUNK_SIZE) {
    const chunk = uniqueMissing.slice(start, start + CHUNK_SIZE);
    const coordsStr = [
      `${origin.lng},${origin.lat}`,
      ...chunk.map(([, v]) => `${v.dest.lng},${v.dest.lat}`),
    ].join(";");
    const url = `${OSRM_BASE}/table/v1/driving/${coordsStr}?sources=0&annotations=distance`;

    try {
      const resp = await fetchWithRetry(url, 6500);
      const json = (await resp.json()) as { code?: string; distances?: Array<Array<number | null>> };
      const row = json.distances?.[0];
      if (!row || row.length < chunk.length + 1) {
        throw new Error("Incomplete OSRM table matrix");
      }

      chunk.forEach(([key, { dest, indices }], cIdx) => {
        const rawMeters = row[cIdx + 1];
        if (typeof rawMeters === "number" && Number.isFinite(rawMeters)) {
          const directM = haversineMeters(origin, dest);
          // Guard rare 0m node-snap edge case when pickup is > 80m away
          const roadKm =
            rawMeters === 0 && directM > 80
              ? Number((Math.max(directM * 1.25, 100) / 1000).toFixed(2))
              : Number((rawMeters / 1000).toFixed(2));
          tableDistanceCache.set(key, { expiresAt: Date.now() + 1000 * 60 * 30, roadKm });
          for (const outIdx of indices) {
            output[outIdx] = { roadKm, estimated: false };
          }
        } else {
          const estKm = Number((haversineMeters(origin, dest) / 1000).toFixed(2));
          for (const outIdx of indices) {
            output[outIdx] = { roadKm: estKm, estimated: true };
          }
        }
      });
    } catch {
      for (const [, { dest, indices }] of chunk) {
        const estKm = Number((haversineMeters(origin, dest) / 1000).toFixed(2));
        for (const outIdx of indices) {
          output[outIdx] = { roadKm: estKm, estimated: true };
        }
      }
    }
  }

  return output.map((item, idx) =>
    item ?? {
      roadKm: Number((haversineMeters(origin, destinations[idx]) / 1000).toFixed(2)),
      estimated: true,
    }
  );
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
