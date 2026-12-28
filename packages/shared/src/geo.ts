import type { GeoJsonLineString, LatLng, TripType } from "./types.js";

const EARTH_RADIUS_M = 6371000;

export function haversineMeters(a: LatLng, b: LatLng): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.sqrt(h));
}

export function pointToSegmentProjection(
  p: LatLng,
  a: LatLng,
  b: LatLng
): { distanceMeters: number; t: number; projected: LatLng } {
  const latScale = Math.cos(((a.lat + b.lat) / 2) * (Math.PI / 180));
  const ax = a.lng * latScale;
  const ay = a.lat;
  const bx = b.lng * latScale;
  const by = b.lat;
  const px = p.lng * latScale;
  const py = p.lat;

  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  let t = 0;
  if (lenSq > 0) {
    t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lenSq));
  }
  const projected: LatLng = {
    lat: ay + t * (by - ay),
    lng: (ax + t * (bx - ax)) / (latScale || 1),
  };
  return {
    distanceMeters: haversineMeters(p, projected),
    t,
    projected,
  };
}

/**
 * Sums vertex-by-vertex geodesic length along an OSRM street LineString in km.
 */
export function polylineRoadLengthKm(coords: [number, number][]): number {
  if (!Array.isArray(coords) || coords.length < 2) return 0;
  let totalM = 0;
  for (let i = 0; i < coords.length - 1; i++) {
    totalM += haversineMeters(
      { lat: coords[i][1], lng: coords[i][0] },
      { lat: coords[i + 1][1], lng: coords[i + 1][0] }
    );
  }
  return Number((totalM / 1000).toFixed(2));
}

/**
 * Finds the nearest point along an OSRM road polyline and its normalized position [0..1].
 */
export function closestPointOnRoadPolyline(
  line: GeoJsonLineString,
  point: LatLng
): { distMeters: number; segIdx: number; t: number; snapped: LatLng; locate: number } {
  const coords = line.coordinates;
  if (!Array.isArray(coords) || coords.length < 2) {
    return { distMeters: Infinity, segIdx: 0, t: 0, snapped: point, locate: 0 };
  }
  let best = { dist: Infinity, segIdx: 0, t: 0, pt: point };
  for (let i = 0; i < coords.length - 1; i++) {
    const a: LatLng = { lat: coords[i][1], lng: coords[i][0] };
    const b: LatLng = { lat: coords[i + 1][1], lng: coords[i + 1][0] };
    const res = pointToSegmentProjection(point, a, b);
    if (res.distanceMeters < best.dist) {
      best = { dist: res.distanceMeters, segIdx: i, t: res.t, pt: res.projected };
    }
  }
  return {
    distMeters: Math.round(best.dist),
    segIdx: best.segIdx,
    t: best.t,
    snapped: best.pt,
    locate: (best.segIdx + best.t) / (coords.length - 1),
  };
}

export interface CorridorSliceResult {
  matched: boolean;
  pickupDistMeters: number;
  dropoffDistMeters: number;
  matchPercent: number;
  sharedRouteRoadKm: number;
  snappedPickup: LatLng;
  snappedDropoff: LatLng;
  sharedSegmentPolyline: GeoJsonLineString;
}

/**
 * Evaluates a passenger pickup & dropoff against a full OSRM road-following GeoJSON LineString
 * and slices the exact shared street segment directly from the driver's road geometry.
 */
export function matchAndSliceRoadCorridor(
  line: GeoJsonLineString,
  pickup: LatLng,
  dropoff: LatLng,
  corridorMeters = 2500
): CorridorSliceResult {
  const coords = line.coordinates;
  if (!Array.isArray(coords) || coords.length < 2) {
    return {
      matched: false,
      pickupDistMeters: Infinity,
      dropoffDistMeters: Infinity,
      matchPercent: 0,
      sharedRouteRoadKm: 0,
      snappedPickup: pickup,
      snappedDropoff: dropoff,
      sharedSegmentPolyline: { type: "LineString", coordinates: [] },
    };
  }

  const bestP = closestPointOnRoadPolyline(line, pickup);
  const bestD = closestPointOnRoadPolyline(line, dropoff);

  const matched =
    bestP.locate < bestD.locate &&
    bestP.distMeters <= corridorMeters &&
    bestD.distMeters <= corridorMeters;

  const slicedCoords: [number, number][] = [];
  if (matched) {
    slicedCoords.push([bestP.snapped.lng, bestP.snapped.lat]);
    for (let k = bestP.segIdx + 1; k <= bestD.segIdx; k++) {
      slicedCoords.push(coords[k]);
    }
    slicedCoords.push([bestD.snapped.lng, bestD.snapped.lat]);
  }

  return {
    matched,
    pickupDistMeters: bestP.distMeters,
    dropoffDistMeters: bestD.distMeters,
    matchPercent: matched
      ? Math.max(18, Math.min(100, Math.round((bestD.locate - bestP.locate) * 100)))
      : 0,
    sharedRouteRoadKm: matched ? polylineRoadLengthKm(slicedCoords) : 0,
    snappedPickup: bestP.snapped,
    snappedDropoff: bestD.snapped,
    sharedSegmentPolyline: {
      type: "LineString",
      coordinates: slicedCoords.length >= 2 ? slicedCoords : [],
    },
  };
}

export function minDistanceToRoadLine(line: GeoJsonLineString, point: LatLng): number {
  return closestPointOnRoadPolyline(line, point).distMeters;
}

export function classifyTripType(distanceKm: number, explicit?: TripType): TripType {
  if (explicit === "intracity" || explicit === "intercity") return explicit;
  return distanceKm >= 35 ? "intercity" : "intracity";
}
