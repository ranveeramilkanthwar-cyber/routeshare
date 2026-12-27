/**
 * Spatial Corridor Matching & Ride Store
 * Mirrors PostGIS ST_DWithin / ST_LineLocatePoint corridor semantics
 * so any passenger pickup & drop-off along a driver's OSRM polyline is matched accurately.
 */

const EARTH_RADIUS_M = 6371000;

export function haversineMeters(a, b) {
  const toRad = (deg) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLon = toRad(b.lng - a.lng);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.sqrt(h));
}

/**
 * Minimum distance in meters from point P to segment AB, plus fractional index along segment.
 */
function pointToSegmentDistance(p, a, b) {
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
  const proj = {
    lat: ay + t * (by - ay),
    lng: (ax + t * (bx - ax)) / (latScale || 1),
  };
  return { distanceMeters: haversineMeters(p, proj), t };
}

/**
 * Evaluates whether a passenger's pickup & drop-off fall within `corridorMeters`
 * of the driver's route polyline, in forward travel order.
 */
export function matchPassengerToPolyline(polyline, pickup, dropoff, corridorMeters = 1500) {
  if (!Array.isArray(polyline) || polyline.length < 2) {
    return { matched: false, pickupDistM: Infinity, dropoffDistM: Infinity, overlapPct: 0 };
  }

  let bestPickup = { dist: Infinity, idx: 0 };
  let bestDropoff = { dist: Infinity, idx: 0 };

  for (let i = 0; i < polyline.length - 1; i++) {
    const segA = polyline[i];
    const segB = polyline[i + 1];
    const pRes = pointToSegmentDistance(pickup, segA, segB);
    if (pRes.distanceMeters < bestPickup.dist) {
      bestPickup = { dist: pRes.distanceMeters, idx: i + pRes.t };
    }
    const dRes = pointToSegmentDistance(dropoff, segA, segB);
    if (dRes.distanceMeters < bestDropoff.dist) {
      bestDropoff = { dist: dRes.distanceMeters, idx: i + dRes.t };
    }
  }

  const forwardOrder = bestPickup.idx < bestDropoff.idx;
  const matched =
    forwardOrder && bestPickup.dist <= corridorMeters && bestDropoff.dist <= corridorMeters;

  const overlapPct = matched
    ? Math.round(((bestDropoff.idx - bestPickup.idx) / (polyline.length - 1)) * 100)
    : 0;

  return {
    matched,
    pickupDistM: Math.round(bestPickup.dist),
    dropoffDistM: Math.round(bestDropoff.dist),
    overlapPct: Math.max(15, Math.min(100, overlapPct)),
  };
}

export function calculateMaxFuelCapInr({ distanceKm, vehicleType, seats = 1 }) {
  const isBike = vehicleType === "bike";
  const commercialBase = isBike ? 20 : 45;
  const commercialRate = isBike ? 11.5 : 21.0;
  const commercialFare = commercialBase + distanceKm * commercialRate;
  const fuelPerKm = isBike ? 2.6 : 7.2;
  const fairSplit = (distanceKm * fuelPerKm) / (seats + 1);
  return {
    commercialFareInr: Math.round(commercialFare),
    maxAllowedShareInr: Math.round(Math.min(commercialFare * 0.48, Math.max(10, fairSplit * 1.15))),
  };
}

// Seeded 24/7 Intracity & Intercity routes across Bengaluru, Mumbai, Pune, Delhi-NCR
export const initialRides = [
  {
    id: "rs-101",
    driverName: "Aarav Sharma",
    driverGender: "male",
    verifiedKyc: true,
    selfieMatched: true,
    rating: 4.9,
    vehicleType: "bike",
    vehicleModel: "Honda CB350",
    plateNumber: "KA-03-MN-4821",
    originName: "Indiranagar Metro, Bengaluru",
    destName: "Electronic City Phase 1, Bengaluru",
    departureTime: "In 12 mins",
    seatsAvailable: 1,
    totalSeats: 1,
    isFree: false,
    priceInr: 45,
    commercialFareInr: 210,
    womenOnly: false,
    distanceKm: 18.4,
    boardingPin: "4829",
    polyline: [
      { lat: 12.9784, lng: 77.6408 },
      { lat: 12.9592, lng: 77.6476 },
      { lat: 12.9352, lng: 77.6245 },
      { lat: 12.9121, lng: 77.6446 },
      { lat: 12.8452, lng: 77.6602 },
    ],
  },
  {
    id: "rs-102",
    driverName: "Priya Nair",
    driverGender: "female",
    verifiedKyc: true,
    selfieMatched: true,
    rating: 4.95,
    vehicleType: "car",
    vehicleModel: "Hyundai i20",
    plateNumber: "KA-01-AB-9014",
    originName: "Hebbal Flyover, Bengaluru",
    destName: "Whitefield ITPL, Bengaluru",
    departureTime: "22:30 (Night Safe)",
    seatsAvailable: 3,
    totalSeats: 3,
    isFree: false,
    priceInr: 75,
    commercialFareInr: 480,
    womenOnly: true,
    distanceKm: 22.1,
    boardingPin: "7310",
    polyline: [
      { lat: 13.0354, lng: 77.5988 },
      { lat: 13.0102, lng: 77.6380 },
      { lat: 12.9960, lng: 77.6950 },
      { lat: 12.9698, lng: 77.7500 },
    ],
  },
  {
    id: "rs-103",
    driverName: "Rohan Kulkarni",
    driverGender: "male",
    verifiedKyc: true,
    selfieMatched: true,
    rating: 4.85,
    vehicleType: "car",
    vehicleModel: "Tata Nexon EV",
    plateNumber: "MH-12-XY-3319",
    originName: "Shivajinagar, Pune",
    destName: "Bandra Kurla Complex, Mumbai",
    departureTime: "06:00 (Intercity)",
    seatsAvailable: 2,
    totalSeats: 3,
    isFree: false,
    priceInr: 320,
    commercialFareInr: 2450,
    womenOnly: false,
    distanceKm: 148.0,
    boardingPin: "9154",
    polyline: [
      { lat: 18.5308, lng: 73.8475 },
      { lat: 18.5913, lng: 73.7389 },
      { lat: 18.7546, lng: 73.4062 },
      { lat: 19.0330, lng: 73.0297 },
      { lat: 19.0653, lng: 72.8682 },
    ],
  },
  {
    id: "rs-104",
    driverName: "Ananya Verma",
    driverGender: "female",
    verifiedKyc: true,
    selfieMatched: true,
    rating: 5.0,
    vehicleType: "bike",
    vehicleModel: "Ather 450X",
    plateNumber: "KA-05-EV-1102",
    originName: "Koramangala 4th Block, Bengaluru",
    destName: "MG Road Metro, Bengaluru",
    departureTime: "In 5 mins",
    seatsAvailable: 1,
    totalSeats: 1,
    isFree: true,
    priceInr: 0,
    commercialFareInr: 135,
    womenOnly: true,
    distanceKm: 7.6,
    boardingPin: "2048",
    polyline: [
      { lat: 12.9352, lng: 77.6245 },
      { lat: 12.9538, lng: 77.6190 },
      { lat: 12.9756, lng: 77.6066 },
    ],
  },
];
