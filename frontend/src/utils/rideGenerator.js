/**
 * Area-Aware Distinct Rider & Route Generator
 * Generates completely distinct drivers, vehicles, regional RTO plates, and DIFFERENT going routes:
 * - mode === "inside_city" ("Intercity" button per user spec: local commutes inside the user's city)
 * - mode === "city_to_city" ("Intracity" button per user spec: city ↔ other taluka or city routes)
 */
import { CITY_LOCAL_ZONES, MAHARASHTRA_PLACES } from "../data/maharashtraGeo";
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
  "Thorat", "Deshpande", "Chitale", "Salunkhe", "Kamble", "Gaikwad", "Naik", "Bapat",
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
  if (lat > 20.5 && lng > 77.5) return ["MH-31", "MH-40", "MH-27", "MH-34"];
  if (lat > 19.4 && lng > 74.8 && lng < 77.5) return ["MH-20", "MH-21", "MH-23", "MH-26"];
  if (lat > 19.5 && lng <= 74.8) return ["MH-15", "MH-18", "MH-19", "MH-39"];
  if (lat < 17.8 && lng < 75.5) return ["MH-09", "MH-10", "MH-11", "MH-07"];
  if (lng < 73.3) return ["MH-01", "MH-02", "MH-03", "MH-04", "MH-43", "MH-46"];
  return ["MH-12", "MH-14", "MH-16", "MH-42"];
}

function buildCurvedPolyline(a, b, idx) {
  const offset = ((idx % 2 === 0 ? 1 : -1) * (0.005 + (idx % 3) * 0.003));
  const m1 = {
    lat: a.lat + (b.lat - a.lat) * 0.33 + offset,
    lng: a.lng + (b.lng - a.lng) * 0.33 - offset,
  };
  const m2 = {
    lat: a.lat + (b.lat - a.lat) * 0.66 - offset * 0.6,
    lng: a.lng + (b.lng - a.lng) * 0.66 + offset * 0.8,
  };
  return [
    { lat: a.lat, lng: a.lng },
    m1,
    m2,
    { lat: b.lat, lng: b.lng },
  ];
}

function buildUniqueRide({ seed, idx, origin, dest, polyline, distanceKm, durationMin, corridorTag, usedNames, usedVehicles }) {
  const isBike = idx % 2 === 1;
  const isFemale = seededRand(seed + 11) > 0.5;
  const womenOnly = isFemale && seededRand(seed + 19) > 0.45;
  const isFree = seededRand(seed + 23) > 0.82;

  const firstPool = isFemale ? FIRST_NAMES_F : FIRST_NAMES_M;
  let driverName = "";
  for (let attempt = 0; attempt < 20; attempt++) {
    const f = firstPool[Math.floor(seededRand(seed + 31 + attempt * 7) * firstPool.length)];
    const l = LAST_NAMES[Math.floor(seededRand(seed + 43 + attempt * 11) * LAST_NAMES.length)];
    const candidate = `${f} ${l}`;
    if (!usedNames.has(candidate)) {
      driverName = candidate;
      usedNames.add(candidate);
      break;
    }
  }
  if (!driverName) driverName = `${firstPool[idx % firstPool.length]} ${LAST_NAMES[(idx * 5) % LAST_NAMES.length]}`;

  const vehPool = isBike ? BIKES : CARS;
  let vehicleModel = vehPool[Math.floor(seededRand(seed + 59) * vehPool.length)];
  for (let attempt = 0; attempt < 12 && usedVehicles.has(vehicleModel); attempt++) {
    vehicleModel = vehPool[(Math.floor(seededRand(seed + 59) * vehPool.length) + attempt) % vehPool.length];
  }
  usedVehicles.add(vehicleModel);

  const rtos = getRegionalRto(origin.lat, origin.lng);
  const rto = rtos[Math.floor(seededRand(seed + 71) * rtos.length)];
  const plateNum = 1000 + Math.floor(seededRand(seed + 83) * 8999);

  const seatsAvailable = isBike ? 1 : 1 + Math.floor(seededRand(seed + 97) * 3);
  const offsetMins = 5 + idx * 13 + Math.floor(seededRand(seed + 101) * 9);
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
    originName: origin.name || "Origin",
    destName: dest.name || "Destination",
    corridorTag,
    departureTime: `${timing.depStr} → ${timing.arrStr} (${durationMin}m)`,
    seatsAvailable,
    totalSeats: seatsAvailable,
    isFree,
    priceInr,
    commercialFareInr: cap.commercialFareInr,
    womenOnly,
    distanceKm,
    boardingPin: String(1000 + Math.floor(seededRand(seed + 139) * 8999)),
    amenities: isBike ? ["Helmet", "Quick Hop"] : ["AC", "Luggage", "Instant Book"],
    polyline,
  };
}

/**
 * Generates rides for an exact searched Pickup -> Dropoff OSRM corridor.
 */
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
        origin: pickup,
        dest: dropoff,
        polyline: route.polyline,
        distanceKm: route.distanceKm,
        durationMin: route.durationMin,
        corridorTag: route.streets?.[i % Math.max(1, route.streets?.length || 1)]
          ? `Via ${route.streets[i % route.streets.length]}`
          : "OSRM Street Match",
        usedNames,
        usedVehicles,
      })
    );
  }
  return out;
}

/**
 * Generates DISTINCT going routes and rides depending on mode:
 * - "inside_city": Short local routes INSIDE the user's current city (neighborhood ↔ neighborhood)
 * - "city_to_city": Regional/highway routes FROM user's city TO surrounding talukas & other cities
 */
export function generateModeSpecificAreaRides(origin, mode = "city_to_city", count = 5) {
  if (!origin) return [];
  const usedNames = new Set();
  const usedVehicles = new Set();
  const baseSeed = hashString(`${origin.name}|${origin.lat.toFixed(3)},${origin.lng.toFixed(3)}|${mode}`);

  if (mode === "inside_city") {
    // Find matching city zone or synthesize distinct local inner-city street hubs around `origin`
    const matchedCityKey = Object.keys(CITY_LOCAL_ZONES).find((city) => {
      const first = CITY_LOCAL_ZONES[city][0];
      return (
        (origin.name || "").toLowerCase().includes(city.toLowerCase()) ||
        haversineMeters(origin, first) / 1000 < 30
      );
    });

    const zones = matchedCityKey
      ? CITY_LOCAL_ZONES[matchedCityKey]
      : [
          { name: `${origin.name || "City"} Central Square`, lat: origin.lat + 0.025, lng: origin.lng + 0.022 },
          { name: `${origin.name || "City"} IT / Industrial Park`, lat: origin.lat - 0.032, lng: origin.lng + 0.034 },
          { name: `${origin.name || "City"} University Campus`, lat: origin.lat + 0.038, lng: origin.lng - 0.028 },
          { name: `${origin.name || "City"} Railway Junction`, lat: origin.lat - 0.021, lng: origin.lng - 0.031 },
          { name: `${origin.name || "City"} Tech Corridor`, lat: origin.lat + 0.015, lng: origin.lng + 0.048 },
          { name: `${origin.name || "City"} Main Market`, lat: origin.lat - 0.035, lng: origin.lng + 0.012 },
        ];

    const results = [];
    for (let i = 0; i < Math.min(count, zones.length); i++) {
      const fromPt = i === 0 ? { name: origin.name || zones[0].name, lat: origin.lat, lng: origin.lng } : zones[i % zones.length];
      const toPt = zones[(i + 2) % zones.length];
      const distKm = Math.max(3.2, Number(((haversineMeters(fromPt, toPt) / 1000) * 1.25).toFixed(1)));
      const durationMin = Math.max(8, Math.round(distKm * 2.5));
      results.push(
        buildUniqueRide({
          seed: baseSeed + i * 521,
          idx: i,
          origin: fromPt,
          dest: toPt,
          polyline: buildCurvedPolyline(fromPt, toPt, i),
          distanceKm: distKm,
          durationMin,
          corridorTag: "Inside-City Local",
          usedNames,
          usedVehicles,
        })
      );
    }
    return results;
  }

  // mode === "city_to_city": City ↔ other Taluka or City (25 km – 380 km)
  const sortedRegional = [...MAHARASHTRA_PLACES]
    .map((p) => ({
      ...p,
      distKm: Number((haversineMeters(origin, p) / 1000).toFixed(1)),
    }))
    .filter((p) => p.distKm >= 25 && p.distKm <= 380)
    .sort((a, b) => a.distKm - b.distKm);

  const targets = sortedRegional.slice(0, count);
  return targets.map((dest, i) => {
    const distKm = Math.max(28, Number((dest.distKm * 1.18).toFixed(1)));
    const durationMin = Math.max(35, Math.round(distKm * 1.35));
    return buildUniqueRide({
      seed: baseSeed + i * 617,
      idx: i,
      origin,
      dest,
      polyline: buildCurvedPolyline(origin, dest, i),
      distanceKm: distKm,
      durationMin,
      corridorTag: `${dest.district} Highway`,
      usedNames,
      usedVehicles,
    });
  });
}
