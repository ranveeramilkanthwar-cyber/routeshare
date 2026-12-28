import type { GeoJsonLineString, LatLng } from "./types.js";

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

export interface CorridorSliceResult {
  matched: boolean;
  pickupDistMeters: number;
  dropoffDistMeters: number;
  matchPercent: number;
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
      snappedPickup: pickup,
      snappedDropoff: dropoff,
      sharedSegmentPolyline: { type: "LineString", coordinates: [] },
    };
  }

  let bestP = { dist: Infinity, segIdx: 0, t: 0, pt: pickup };
  let bestD = { dist: Infinity, segIdx: 0, t: 0, pt: dropoff };

  for (let i = 0; i < coords.length - 1; i++) {
    const a: LatLng = { lat: coords[i][1], lng: coords[i][0] };
    const b: LatLng = { lat: coords[i + 1][1], lng: coords[i + 1][0] };
    const pRes = pointToSegmentProjection(pickup, a, b);
    if (pRes.distanceMeters < bestP.dist) {
      bestP = { dist: pRes.distanceMeters, segIdx: i, t: pRes.t, pt: pRes.projected };
    }
    const dRes = pointToSegmentProjection(dropoff, a, b);
    if (dRes.distanceMeters < bestD.dist) {
      bestD = { dist: dRes.distanceMeters, segIdx: i, t: dRes.t, pt: dRes.projected };
    }
  }

  const pLocate = (bestP.segIdx + bestP.t) / (coords.length - 1);
  const dLocate = (bestD.segIdx + bestD.t) / (coords.length - 1);
  const matched =
    pLocate < dLocate &&
    bestP.dist <= corridorMeters &&
    bestD.dist <= corridorMeters;

  const slicedCoords: [number, number][] = [];
  if (matched) {
    slicedCoords.push([bestP.pt.lng, bestP.pt.lat]);
    for (let k = bestP.segIdx + 1; k <= bestD.segIdx; k++) {
      slicedCoords.push(coords[k]);
    }
    slicedCoords.push([bestD.pt.lng, bestD.pt.lat]);
  }

  return {
    matched,
    pickupDistMeters: Math.round(bestP.dist),
    dropoffDistMeters: Math.round(bestD.dist),
    matchPercent: matched ? Math.max(18, Math.min(100, Math.round((dLocate - pLocate) * 100))) : 0,
    snappedPickup: bestP.pt,
    snappedDropoff: bestD.pt,
    sharedSegmentPolyline: {
      type: "LineString",
      coordinates: slicedCoords.length >= 2 ? slicedCoords : [],
    },
  };
}

export function minDistanceToRoadLine(line: GeoJsonLineString, point: LatLng): number {
  const coords = line.coordinates;
  if (!coords || coords.length < 2) return Infinity;
  let best = Infinity;
  for (let i = 0; i < coords.length - 1; i++) {
    const a: LatLng = { lat: coords[i][1], lng: coords[i][0] };
    const b: LatLng = { lat: coords[i + 1][1], lng: coords[i + 1][0] };
    const d = pointToSegmentProjection(point, a, b).distanceMeters;
    if (d < best) best = d;
  }
  return Math.round(best);
}
