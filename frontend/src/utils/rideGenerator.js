/**
 * Area-Aware Dynamic Rider & Ride Generator
 * Produces completely distinct riders, vehicles, regional RTO plates, and routes
 * for every searched area, district, village, and corridor—never repeating the same riders.
 */
import { MAHARASHTRA_PLACES } from "../data/maharashtraGeo";
import { calculateMaxFuelCapInr, formatClockTiming, haversineMeters } from "./spatial";

const FIRST_NAMES_M = [
  "Aarav", "Omkar", "Siddharth", "Pratik", "Rohan", "Vikram", "Nikhil", "Tanmay",
  "Saurabh", "Harshad", "Kunal", "Akshay", "Tejas", "Yashwant", "Chinmay", "Abhishek",
  "Gaurav", "Vivek", "Mandar", "Amey", "Pranav", "Rutwik", "Shubham", "Sanket", "Mihir",
];

const FIRST_NAMES_F = [
  "Sneha", "Prajakta", "Tejaswini", "Ananya", "Meera", "Aditi", "Neha", "Rutuja",
  "Pooja", "Sayali", "Manasi", "Shraddha", "Kalyani", "Pallavi", "Gauri", "Vaishnavi",
  "Ishwari", "Aboli", "Mugdha", "Ketaki",
];

const LAST_NAMES = [
  "Deshmukh", "Kulkarni", "Joshi", "Patil", "Shinde", "Chavan", "Pawar", "Gokhale",
  "Jadhav", "Bhosale", "More", "Sawant", "Mane", "Rane", "Phadke", "Kadam",
  "Thorat", "Deshpande", "Chitale", "Salunkhe", "Kamble", "Gaikwad", "Kulkarni", "Naik",
];

const CARS = [
  "Tata Nexon EV", "Maruti Swift Dzire", "Hyundai i20", "Maruti Ertiga",
  "Mahindra XUV700", "Honda City", "Tata Tiago EV", "Toyota Innova Hycross",
  "Kia Seltos", "Hyundai Creta", "Volkswagen Virtus", "Skoda Slavia",
  "Maruti Baleno", "Tata Punch EV", "MG Windsor EV",
];

const BIKES = [
  "Ather 450X", "TVS iQube EV", "Royal Enfield Hunter 350", "Honda CB350",
  "Bajaj Pulsar N160", "Honda Activa 6G", "Ola S1 Pro", "Yamaha FZ-S",
  "TVS Apache RTR 160", "Bajaj Chetak EV", "Suzuki Access 125", "Hero Xpulse 200",
];

function hashString(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

function seededRand(seed) {
  const x = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
}

function getRegionalRto(lat, lng) {
  if (lat > 20.5 && lng > 77.5) return ["MH-31", "MH-40", "MH-27", "MH-34"]; // Nagpur / Vidarbha
  if (lat > 19.4 && lng > 74.8 && lng < 77.5) return ["MH-20", "MH-21", "MH-23", "MH-26"]; // Marathwada
  if (lat > 19.5 && lng <= 74.8) return ["MH-15", "MH-18", "MH-19", "MH-39"]; // Nashik / North MH
  if (lat < 17.8 && lng < 75.5) return ["MH-09", "MH-10", "MH-11", "MH-07"]; // Kolhapur / Satara / Konkan
  if (lng < 73.3) return ["MH-01", "MH-02", "MH-03", "MH-04", "MH-43", "MH-46"]; // Mumbai / Thane / Raigad
  return ["MH-12", "MH-14", "MH-16", "MH-42"]; // Pune / Ahilyanagar
}

function buildUniqueRide({ seed, idx, pickup, dropoff, polyline, distanceKm, durationMin, streets, usedNames, usedVehicles }) {
  const isBike = idx % 2 === 1;
  const isFemale = seededRand(seed + 11) > 0.5;
  const womenOnly = isFemale && seededRand(seed + 19) > 0.45;
  const isFree = seededRand(seed + 23) > 0.85;

  const firstPool = isFemale ? FIRST_NAMES_F : FIRST_NAMES_M;
  let driverName = "";
  for (let attempt = 0; attempt < 15; attempt++) {
    const f = firstPool[Math.floor(seededRand(seed + 31 + attempt * 7) * firstPool.length)];
    const l = LAST_NAMES[Math.floor(seededRand(seed + 43 + attempt * 11) * LAST_NAMES.length)];
    const candidate = `${f} ${l}`;
    if (!usedNames.has(candidate)) {
      driverName = candidate;
      usedNames.add(candidate);
      break;
    }
  }
  if (!driverName) driverName = `${firstPool[idx % firstPool.length]} ${LAST_NAMES[(idx * 3) % LAST_NAMES.length]}`;

  const vehPool = isBike ? BIKES : CARS;
  let vehicleModel = vehPool[Math.floor(seededRand(seed + 59) * vehPool.length)];
  for (let attempt = 0; attempt < 10 && usedVehicles.has(vehicleModel); attempt++) {
    vehicleModel = vehPool[(Math.floor(seededRand(seed + 59) * vehPool.length) + attempt) % vehPool.length];
  }
  usedVehicles.add(vehicleModel);

  const rtos = getRegionalRto(pickup.lat, pickup.lng);
  const rto = rtos[Math.floor(seededRand(seed + 71) * rtos.length)];
  const plateNum = 1000 + Math.floor(seededRand(seed + 83) * 8999);

  const seatsAvailable = isBike ? 1 : 1 + Math.floor(seededRand(seed + 97) * 3);
  const offsetMins = 6 + idx * 14 + Math.floor(seededRand(seed + 101) * 9);
  const timing = formatClockTiming(offsetMins, durationMin);
  const cap = calculateMaxFuelCapInr({
    distanceKm,
    vehicleType: isBike ? "bike" : "car",
    seats: seatsAvailable,
  });

  const priceInr = isFree ? 0 : Math.max(10, Math.round(cap.maxAllowedShareInr * (0.82 + seededRand(seed + 113) * 0.16)));

  return {
    id: `dyn-${seed}-${idx}`,
    isDynamic: true,
    driverName,
    driverGender: isFemale ? "female" : "male",
    verifiedKyc: true,
    selfieMatched: true,
    rating: Number((4.78 + seededRand(seed + 127) * 0.21).toFixed(2)),
    vehicleType: isBike ? "bike" : "car",
    vehicleModel,
    plateNumber: `${rto}-RS-${plateNum}`,
    originName: pickup.name || "Selected Pickup",
    destName: dropoff.name || "Selected Drop-off",
    corridorTag: streets?.[idx % Math.max(1, streets?.length || 1)]
      ? `Via ${streets[idx % streets.length]}`
      : `${rto} Local Corridor`,
    departureTime: `${timing.depStr} → ${timing.arrStr} (${durationMin}m)`,
    seatsAvailable,
    totalSeats: seatsAvailable,
    isFree,
    priceInr,
    commercialFareInr: cap.commercialFareInr,
    womenOnly,
    distanceKm,
    boardingPin: String(1000 + Math.floor(seededRand(seed + 139) * 8999)),
    polyline,
  };
}

export function generateVariedCorridorRides({ pickup, dropoff, route, count = 4 }) {
  if (!pickup || !dropoff || !route) return [];
  const key = `${pickup.name}|${dropoff.name}|${pickup.lat.toFixed(4)},${pickup.lng.toFixed(4)}->${dropoff.lat.toFixed(4)},${dropoff.lng.toFixed(4)}`;
  const baseSeed = hashString(key);
  const usedNames = new Set();
  const usedVehicles = new Set();

  const out = [];
  for (let i = 0; i < count; i++) {
    out.push(
      buildUniqueRide({
        seed: baseSeed + i * 313,
        idx: i,
        pickup,
        dropoff,
        polyline: route.polyline,
        distanceKm: route.distanceKm,
        durationMin: route.durationMin,
        streets: route.streets,
        usedNames,
        usedVehicles,
      })
    );
  }
  return out;
}

export function generateNearbyAreaRides(origin, mode = "intracity", count = 4) {
  if (!origin) return [];
  const sorted = [...MAHARASHTRA_PLACES]
    .map((p) => ({
      ...p,
      distKm: Number((haversineMeters(origin, p) / 1000).toFixed(1)),
    }))
    .filter((p) => (mode === "intracity" ? p.distKm >= 3 && p.distKm <= 65 : p.distKm > 35 && p.distKm <= 320))
    .sort((a, b) => a.distKm - b.distKm);

  const candidates = sorted.length >= count ? sorted.slice(0, count) : sorted;
  if (candidates.length === 0) return [];

  const baseSeed = hashString(`${origin.name}|${origin.lat.toFixed(4)},${origin.lng.toFixed(4)}|${mode}`);
  const usedNames = new Set();
  const usedVehicles = new Set();

  return candidates.map((dest, i) => {
    const distKm = Math.max(4, Number((dest.distKm * 1.18).toFixed(1)));
    const durationMin = Math.max(10, Math.round(distKm * 1.7));
    const polyline = [
      { lat: origin.lat, lng: origin.lng },
      { lat: (origin.lat + dest.lat) / 2 + 0.004, lng: (origin.lng + dest.lng) / 2 - 0.004 },
      { lat: dest.lat, lng: dest.lng },
    ];
    return buildUniqueRide({
      seed: baseSeed + i * 419,
      idx: i,
      pickup: origin,
      dropoff: dest,
      polyline,
      distanceKm: distKm,
      durationMin,
      streets: [`${dest.district} Road`],
      usedNames,
      usedVehicles,
    });
  });
}
