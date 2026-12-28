import "dotenv/config";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import bcrypt from "bcryptjs";
import {
  calculateFareCap,
  classifyTripType,
  haversineMeters,
  isNightHour,
  minDistanceToRoadLine,
  polylineRoadLengthKm,
  type BookingStatus,
  type EmergencyContact,
  type GeoJsonLineString,
  type LatLng,
  type RideBooking,
  type RideRecord,
  type RideStatus,
  type SafetyEvent,
  type TripType,
  type TrustReview,
  type UserPublic,
  type VehicleType,
} from "@routeshare/shared";
import { CORRIDOR_TEMPLATE_DEFS, type CorridorTemplateDef } from "./corridorDefs.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const SEED_DATA_DIR = __dirname.includes(`${path.sep}dist${path.sep}`)
  ? path.resolve(__dirname.replace(`${path.sep}dist${path.sep}`, `${path.sep}src${path.sep}`), "data")
  : path.resolve(__dirname, "data");
export const TEMPLATES_FILE = path.join(SEED_DATA_DIR, "corridor-templates.json");
export const BUNDLE_FILE = path.join(SEED_DATA_DIR, "seed-bundle.json");

const OSRM_BASE = process.env.OSRM_BASE_URL || "https://router.project-osrm.org";
const PUNE_CENTER: LatLng = { lat: 18.5204, lng: 73.8567 };

export interface StoredKycRecord {
  id: string;
  userId: string;
  docType: string;
  maskedDocRef: string;
  vehicleType: string;
  vehicleNumber?: string;
  vehicleModel?: string;
  selfieMatchScore: number;
  geminiVerificationJson: Record<string, unknown>;
  status: "pending" | "verified" | "rejected";
  verifiedAt: string;
}

export interface RideMessageRecord {
  id: string;
  rideId: string;
  senderId: string;
  senderName: string;
  body: string;
  createdAt: string;
}

export interface CorridorTemplate {
  id: string;
  tripType: TripType;
  ringHintKm: number;
  originName: string;
  destName: string;
  origin: LatLng;
  dest: LatLng;
  distanceKm: number;
  durationMin: number;
  minDistFromPuneCenterM: number;
  polyline: GeoJsonLineString;
}

export interface CompactSeedRide {
  id: string;
  driverId: string;
  templateId: string;
  sliceStartIdx: number;
  sliceEndIdx: number;
  tripType: TripType;
  vehicleType: VehicleType;
  vehicleModel: string;
  vehicleNumberMasked: string;
  originName: string;
  destName: string;
  origin: LatLng;
  dest: LatLng;
  distanceKm: number;
  durationMin: number;
  departureTime: string;
  totalSeats: number;
  availableSeats: number;
  isFree: boolean;
  pricePerSeatInr: number;
  maxAllowedCapInr: number;
  womenOnly: boolean;
  isNightRide: boolean;
  notes: string;
  status: RideStatus;
  createdAt: string;
}

export interface SeedBundle {
  generatedAt: string;
  users: Array<UserPublic & { passwordHash: string }>;
  kyc: StoredKycRecord[];
  contacts: EmergencyContact[];
  rides: CompactSeedRide[];
  bookings: RideBooking[];
  messages: RideMessageRecord[];
  safetyEvents: SafetyEvent[];
  reviews: TrustReview[];
}

function deterministicUuid(tag: string): string {
  const hex = crypto.createHash("sha256").update(tag).digest("hex").slice(0, 32);
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-8${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

function createPrng(seed = 20261228) {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

/**
 * Curvature-preserving Ramer-Douglas-Peucker simplification used ONLY on ultra-long >300pt
 * highway polylines so disk templates remain compact while hugging every road turn accurately.
 */
function simplifyLineByTolerance(coords: [number, number][], epsilonMeters: number): [number, number][] {
  if (coords.length <= 260) return coords;
  const keep = new Uint8Array(coords.length);
  keep[0] = 1;
  keep[coords.length - 1] = 1;
  const stack: Array<[number, number]> = [[0, coords.length - 1]];

  while (stack.length > 0) {
    const [start, end] = stack.pop()!;
    if (end - start <= 1) continue;
    let maxDist = -1;
    let maxIdx = -1;
    const [ax, ay] = coords[start];
    const [bx, by] = coords[end];
    const latScale = Math.cos(((ay + by) / 2) * (Math.PI / 180));
    const dx = (bx - ax) * latScale;
    const dy = by - ay;
    const lenSq = dx * dx + dy * dy;

    for (let i = start + 1; i < end; i++) {
      const [px, py] = coords[i];
      let projLng = ax;
      let projLat = ay;
      if (lenSq > 0) {
        const t = Math.max(0, Math.min(1, (((px - ax) * latScale) * dx + (py - ay) * dy) / lenSq));
        projLng = ax + t * (bx - ax);
        projLat = ay + t * (by - ay);
      }
      const d = haversineMeters({ lat: py, lng: px }, { lat: projLat, lng: projLng });
      if (d > maxDist) {
        maxDist = d;
        maxIdx = i;
      }
    }
    if (maxDist > epsilonMeters && maxIdx > start && maxIdx < end) {
      keep[maxIdx] = 1;
      stack.push([start, maxIdx], [maxIdx, end]);
    }
  }

  return coords.filter((_, idx) => keep[idx] === 1);
}

async function fetchOsrmTemplate(def: CorridorTemplateDef): Promise<CorridorTemplate> {
  const url = `${OSRM_BASE}/route/v1/driving/${def.origin.lng},${def.origin.lat};${def.dest.lng},${def.dest.lat}?overview=full&geometries=geojson`;
  for (let attempt = 0; attempt < 3; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12000);
    try {
      const resp = await fetch(url, { signal: controller.signal, headers: { "User-Agent": "RouteShare-Seed/1.0" } });
      clearTimeout(timer);
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const json = (await resp.json()) as {
        routes?: Array<{ distance: number; duration: number; geometry?: { coordinates: [number, number][] } }>;
      };
      const r = json.routes?.[0];
      if (!r?.geometry?.coordinates || r.geometry.coordinates.length < 2) {
        throw new Error("Empty OSRM geometry");
      }
      const tolerance = def.tripType === "intercity" ? 35 : 8;
      const compacted = simplifyLineByTolerance(r.geometry.coordinates, tolerance);
      const polyline: GeoJsonLineString = { type: "LineString", coordinates: compacted };
      return {
        id: def.id,
        tripType: def.tripType,
        ringHintKm: def.ringHintKm,
        originName: def.originName,
        destName: def.destName,
        origin: def.origin,
        dest: def.dest,
        distanceKm: Number((r.distance / 1000).toFixed(2)),
        durationMin: Math.max(4, Math.round(r.duration / 60)),
        minDistFromPuneCenterM: minDistanceToRoadLine(polyline, PUNE_CENTER),
        polyline,
      };
    } catch (err) {
      clearTimeout(timer);
      if (attempt === 2) throw err;
      await new Promise((res) => setTimeout(res, 600 * (attempt + 1)));
    }
  }
  throw new Error(`Failed to fetch OSRM route for ${def.id}`);
}

export async function ensureCorridorTemplates(refresh = false): Promise<CorridorTemplate[]> {
  fs.mkdirSync(SEED_DATA_DIR, { recursive: true });
  if (!refresh && fs.existsSync(TEMPLATES_FILE)) {
    const existing = JSON.parse(fs.readFileSync(TEMPLATES_FILE, "utf8")) as CorridorTemplate[];
    const byId = new Map(existing.map((t) => [t.id, t]));
    if (CORRIDOR_TEMPLATE_DEFS.every((d) => byId.has(d.id))) {
      return existing;
    }
  }

  console.log(`Fetching ${CORRIDOR_TEMPLATE_DEFS.length} real street-wise OSRM corridor templates...`);
  const existingMap = new Map<string, CorridorTemplate>();
  if (fs.existsSync(TEMPLATES_FILE) && !refresh) {
    const prev = JSON.parse(fs.readFileSync(TEMPLATES_FILE, "utf8")) as CorridorTemplate[];
    for (const p of prev) existingMap.set(p.id, p);
  }

  const results: CorridorTemplate[] = [];
  for (let i = 0; i < CORRIDOR_TEMPLATE_DEFS.length; i++) {
    const def = CORRIDOR_TEMPLATE_DEFS[i];
    if (!refresh && existingMap.has(def.id)) {
      results.push(existingMap.get(def.id)!);
      continue;
    }
    const tpl = await fetchOsrmTemplate(def);
    results.push(tpl);
    console.log(
      `  [${i + 1}/${CORRIDOR_TEMPLATE_DEFS.length}] ${tpl.id}: ${tpl.distanceKm} km, ${tpl.polyline.coordinates.length} pts, centerDist=${tpl.minDistFromPuneCenterM}m`
    );
    await new Promise((res) => setTimeout(res, 180));
  }

  fs.writeFileSync(TEMPLATES_FILE, JSON.stringify(results), "utf8");
  return results;
}

const MALE_FIRST = [
  "Aarav", "Rohan", "Siddharth", "Pranav", "Omkar", "Aditya", "Vikram", "Kunal",
  "Sagar", "Nikhil", "Tejas", "Harsh", "Chinmay", "Tanmay", "Manish", "Gaurav",
  "Yash", "Saurabh", "Aniket", "Mayur", "Amol", "Swapnil", "Abhishek", "Varun",
  "Devansh", "Rajesh", "Kiran", "Ajinkya", "Shubham", "Mandar", "Tushar", "Akshay",
];
const FEMALE_FIRST = [
  "Sneha", "Priya", "Ananya", "Neha", "Pooja", "Aditi", "Rutuja", "Shruti",
  "Meera", "Kavita", "Sayali", "Pallavi", "Vaishnavi", "Tanvi", "Komal", "Gauri",
  "Sakshi", "Aishwarya", "Mugdha", "Manasi", "Rhea", "Nandini", "Divya", "Sonali",
  "Amruta", "Sonal", "Pranjal", "Isha",
];
const LAST_NAMES = [
  "Deshmukh", "Kulkarni", "Joshi", "Patil", "Chavan", "Sawant", "Shinde", "Gokhale",
  "Bhosale", "Kale", "Jadhav", "Naik", "Apte", "Pawar", "Dixit", "Marathe",
  "Kamble", "Phadke", "Rane", "Chitale", "Khadilkar", "Bhat", "Nimbalkar", "Sathe",
];

const CAR_MODELS = [
  "Tata Nexon EV", "Tata Tiago EV", "Maruti Baleno", "Maruti Swift Dzire",
  "Hyundai i20", "Hyundai Creta", "Honda City", "Mahindra XUV700",
  "Kia Seltos", "MG ZS EV", "Toyota Hyryder", "Tata Punch EV",
];
const BIKE_MODELS = [
  "Ather 450X", "Ola S1 Pro", "Honda Activa 6G", "TVS Jupiter 125",
  "Bajaj Pulsar N160", "Yamaha FZ-S", "RE Hunter 350", "TVS iQube Electric",
];

const CHAT_SNIPPETS = [
  "Reaching your pickup chowk in 4 minutes.",
  "I am waiting near the metro pillar in a silver hatchback.",
  "Wearing a navy helmet — please share your 4-digit boarding PIN at pickup.",
  "Running on schedule, traffic is light near Deccan.",
  "Spare ISI helmet is ready in the boot.",
  "Just crossed the signal, look for hazard lights on the left curb.",
  "Can drop you right outside the main gate along the highway.",
  "Reached the corner, ping if you need 2 extra minutes.",
];

const REVIEW_COMMENTS = [
  "Very smooth drive and exact corridor drop-off.",
  "Punctual departure, clean vehicle, and comfortable fuel split.",
  "Safe late-night ride with live guardian link shared upfront.",
  "Polite commuter and great route awareness through traffic.",
  "Seamless boarding with 4-digit PIN and zero detour.",
];

export async function generateSeedBundle(refreshOsrm = false): Promise<SeedBundle> {
  const templates = await ensureCorridorTemplates(refreshOsrm);
  const rand = createPrng(20261228);
  const demoPasswordHash = await bcrypt.hash("RouteShare@2026", 10);
  const baseNow = Date.now();

  const pick = <T>(arr: T[]) => arr[Math.floor(rand() * arr.length)];

  // 1. 128 Users (including 3 documented demo logins + 125 synthetic)
  const users: Array<UserPublic & { passwordHash: string }> = [];
  const fixedUsers: Array<{
    id: string;
    fullName: string;
    email: string;
    phone: string;
    gender: UserPublic["gender"];
    role: UserPublic["role"];
    trustScore: number;
    totalRides: number;
    co2SavedKg: number;
    fuelMoneySavedInr: number;
  }> = [
    {
      id: "11111111-1111-4111-8111-111111111101",
      fullName: "Aarav Deshmukh",
      email: "aarav.driver@routeshare.in",
      phone: "+919876543210",
      gender: "male",
      role: "both",
      trustScore: 4.95,
      totalRides: 84,
      co2SavedKg: 142.4,
      fuelMoneySavedInr: 9850,
    },
    {
      id: "11111111-1111-4111-8111-111111111102",
      fullName: "Sneha Kulkarni",
      email: "sneha.night@routeshare.in",
      phone: "+919876543211",
      gender: "female",
      role: "both",
      trustScore: 4.98,
      totalRides: 69,
      co2SavedKg: 94.2,
      fuelMoneySavedInr: 7420,
    },
    {
      id: "11111111-1111-4111-8111-111111111103",
      fullName: "Rohan Joshi",
      email: "rohan.rider@routeshare.in",
      phone: "+919876543212",
      gender: "male",
      role: "rider",
      trustScore: 4.92,
      totalRides: 38,
      co2SavedKg: 58.6,
      fuelMoneySavedInr: 4680,
    },
  ];

  for (const fu of fixedUsers) {
    users.push({
      ...fu,
      passwordHash: demoPasswordHash,
      kycStatus: "verified",
      createdAt: new Date(baseNow - 90 * 86400_000).toISOString(),
    });
  }

  for (let i = 4; i <= 128; i++) {
    const isFemale = i % 10 < 4 || i <= 45 && i % 2 === 0;
    const first = isFemale ? pick(FEMALE_FIRST) : pick(MALE_FIRST);
    const last = pick(LAST_NAMES);
    const fullName = `${first} ${last}`;
    const role: UserPublic["role"] = i <= 60 ? "driver" : i <= 92 ? "both" : "rider";
    const totalRides = 3 + Math.floor(rand() * 135);
    const trustScore = Number((3.85 + rand() * 1.15).toFixed(2));
    const verified = i <= 112;
    users.push({
      id: deterministicUuid(`user-${i}`),
      fullName,
      email: `${first.toLowerCase()}.${last.toLowerCase()}.${i}@routeshare.in`,
      phone: `+9198${String(10000000 + i * 7919).slice(0, 8)}`,
      passwordHash: demoPasswordHash,
      gender: isFemale ? "female" : i % 37 === 0 ? "other" : "male",
      role,
      trustScore: Math.min(5, trustScore),
      totalRides,
      co2SavedKg: Number((totalRides * (1.2 + rand() * 1.6)).toFixed(2)),
      fuelMoneySavedInr: Math.round(totalRides * (85 + rand() * 110)),
      kycStatus: verified ? "verified" : "pending",
      createdAt: new Date(baseNow - (10 + Math.floor(rand() * 180)) * 86400_000).toISOString(),
    });
  }

  // 2. 90 KYC & Vehicle Records
  const kyc: StoredKycRecord[] = [];
  const vehiclePoolDrivers = users.filter((u) => u.role === "driver" || u.role === "both").slice(0, 90);
  const rtoCodes = ["MH-12", "MH-14", "MH-01", "MH-02", "MH-04", "MH-15"];

  vehiclePoolDrivers.forEach((drv, idx) => {
    const vType: VehicleType = idx === 1 || idx % 3 === 1 ? "bike" : "car";
    const model =
      idx === 0
        ? "Tata Nexon EV"
        : idx === 1
        ? "Ather 450X"
        : vType === "car"
        ? pick(CAR_MODELS)
        : pick(BIKE_MODELS);
    const suffix = String(1000 + ((idx * 317 + 4821) % 8999));
    const rto = rtoCodes[idx % rtoCodes.length];
    const plate = `${rto}-RS-${suffix}`;
    const docTypes = ["Driving License", "Vehicle RC", "Aadhaar"];
    const docType = idx < 2 ? "Driving License" : docTypes[idx % docTypes.length];

    kyc.push({
      id: deterministicUuid(`kyc-${drv.id}`),
      userId: drv.id,
      docType,
      maskedDocRef: docType === "Aadhaar" ? `[Aadhaar Redacted] XXXX-${suffix}` : `XXXX-XXXX-${suffix}`,
      vehicleType: vType,
      vehicleNumber: plate,
      vehicleModel: model,
      selfieMatchScore: Number((0.92 + rand() * 0.075).toFixed(3)),
      geminiVerificationJson: {
        summary: `Verified ${docType} & ${model} (${plate})`,
        faceMatchPassed: true,
        rtoClass: vType === "bike" ? "MCWG" : "LMV",
      },
      status: "verified",
      verifiedAt: new Date(baseNow - (5 + (idx % 60)) * 86400_000).toISOString(),
    });
  });

  // 3. 170 Emergency Contacts
  const contacts: EmergencyContact[] = [];
  const relations = ["Mother", "Father", "Spouse", "Sister", "Brother", "Friend", "Colleague"];
  for (let i = 0; i < users.length; i++) {
    const u = users[i];
    const count = i < 42 ? 2 : 1;
    for (let c = 0; c < count; c++) {
      const contactFirst = pick(c === 0 ? FEMALE_FIRST : MALE_FIRST);
      const contactLast = u.fullName.split(" ")[1] || pick(LAST_NAMES);
      contacts.push({
        id: deterministicUuid(`contact-${u.id}-${c}`),
        userId: u.id,
        name:
          i === 2 && c === 0
            ? "Meera Joshi (Guardian)"
            : `${contactFirst} ${contactLast}`,
        phone: `+9197${String(20000000 + (i * 2 + c) * 6133).slice(0, 8)}`,
        relationship: relations[(i + c) % relations.length],
        notifyOnNightRide: c === 0 || rand() > 0.35,
      });
    }
  }

  // 4. 264 Realistic Rides (~190 Intracity + ~74 Intercity)
  const rides: CompactSeedRide[] = [];
  const intracityTpls = templates.filter((t) => t.tripType === "intracity");
  const intercityTpls = templates.filter((t) => t.tripType === "intercity");
  const driverKycMap = new Map(kyc.map((k) => [k.userId, k]));

  // Time bands anchored cleanly across morning/campus/evening/night shifts
  const todayBase = new Date();
  todayBase.setMinutes(0, 0, 0);
  const offsetHours = [0.5, 1.5, 3, 5, 9, 12, 16, 20, 23, 27]; // spans day & night (20:00 - 05:00)

  const addSeededRide = (opts: {
    index: number;
    fixedId?: string;
    tpl: CorridorTemplate;
    driver: UserPublic & { passwordHash: string };
    subSliceMode: number; // 0=full, 1=first-75%, 2=last-75%
    isNightSlot?: boolean;
    forceFree?: boolean;
  }) => {
    const coords = opts.tpl.polyline.coordinates;
    const len = coords.length;
    let sIdx = 0;
    let eIdx = len - 1;
    if (opts.subSliceMode === 1 && len >= 16) {
      eIdx = Math.max(8, Math.floor(len * 0.78));
    } else if (opts.subSliceMode === 2 && len >= 16) {
      sIdx = Math.min(len - 9, Math.floor(len * 0.12));
      eIdx = Math.max(sIdx + 8, Math.floor(len * 0.92));
    }

    const slicedCoords = coords.slice(sIdx, eIdx + 1);
    const origin = { lat: slicedCoords[0][1], lng: slicedCoords[0][0] };
    const dest = { lat: slicedCoords[slicedCoords.length - 1][1], lng: slicedCoords[slicedCoords.length - 1][0] };
    const distanceKm = polylineRoadLengthKm(slicedCoords);
    const ratio = distanceKm / Math.max(0.4, opts.tpl.distanceKm);
    const durationMin = Math.max(4, Math.round(opts.tpl.durationMin * ratio));

    const drvKyc = driverKycMap.get(opts.driver.id);
    const vehicleType: VehicleType = (drvKyc?.vehicleType === "bike" ? "bike" : "car");
    const totalSeats = vehicleType === "bike" ? 1 : 2 + (opts.index % 3);
    const cap = calculateFareCap(distanceKm, vehicleType, totalSeats);
    const isFree = opts.forceFree ?? opts.index % 3 === 0;
    const pricePerSeatInr = isFree
      ? 0
      : Math.max(10, Math.min(cap.maxAllowedCapInr, Math.round(cap.maxAllowedCapInr * (0.65 + (opts.index % 4) * 0.08))));

    let depDate = new Date(todayBase.getTime() + offsetHours[opts.index % offsetHours.length] * 3600_000 + (opts.index % 45) * 60_000);
    if (opts.isNightSlot) {
      const nDate = new Date(baseNow + 3600_000);
      nDate.setHours(21 + (opts.index % 4), (opts.index * 7) % 60, 0, 0);
      if (nDate.getTime() <= baseNow) nDate.setDate(nDate.getDate() + 1);
      depDate = nDate;
    }
    const departureTime = depDate.toISOString();
    const womenOnly = opts.driver.gender === "female" && (opts.index % 2 === 0);
    const tripType = classifyTripType(distanceKm, opts.tpl.tripType);
    const originSuffix = opts.subSliceMode === 2 ? " (Mid Corridor)" : "";
    const destSuffix = opts.subSliceMode === 1 ? " (Junction Drop)" : "";
    const status: RideStatus = opts.index % 5 === 0 ? "scheduled" : "active";

    rides.push({
      id: opts.fixedId || deterministicUuid(`ride-${opts.index}`),
      driverId: opts.driver.id,
      templateId: opts.tpl.id,
      sliceStartIdx: sIdx,
      sliceEndIdx: eIdx,
      tripType,
      vehicleType,
      vehicleModel: drvKyc?.vehicleModel || (vehicleType === "bike" ? "Ather 450X" : "Tata Nexon EV"),
      vehicleNumberMasked: drvKyc?.vehicleNumber || "MH-12-RS-4821",
      originName: `${opts.tpl.originName}${originSuffix}`,
      destName: `${opts.tpl.destName}${destSuffix}`,
      origin,
      dest,
      distanceKm,
      durationMin,
      departureTime,
      totalSeats,
      availableSeats: Math.max(1, vehicleType === "bike" ? 1 : totalSeats - (opts.index % 2 === 0 ? 1 : 0)),
      isFree,
      pricePerSeatInr,
      maxAllowedCapInr: cap.maxAllowedCapInr,
      womenOnly,
      isNightRide: isNightHour(departureTime),
      notes:
        tripType === "intercity"
          ? `Highway ${vehicleType} share along real OSRM corridor. Verified KYC & PIN boarding.`
          : `Daily intracity street corridor commute. Mid-route pickup & drop welcome.`,
      status,
      createdAt: new Date(baseNow - (opts.index % 72) * 3600_000).toISOString(),
    });
  };

  // Pin 2 canonical showcase rides first (including 22222222-...-201 for existing docs/links)
  const hinjewadiTpl = templates.find((t) => t.id === "pune_it_hinjewadi_kharadi") || intracityTpls[0];
  addSeededRide({
    index: 0,
    fixedId: "22222222-2222-4222-8222-222222222201",
    tpl: hinjewadiTpl,
    driver: users[0],
    subSliceMode: 0,
    forceFree: false,
  });

  const mumAndheriTpl = templates.find((t) => t.id === "mum_andheri_bkc") || intracityTpls[1];
  addSeededRide({
    index: 1,
    fixedId: "22222222-2222-4222-8222-222222222202",
    tpl: mumAndheriTpl,
    driver: users[1],
    subSliceMode: 0,
    forceFree: true,
    isNightSlot: true,
  });

  // Generate remaining 188 Intracity rides across all rings & shifts (total = 190 intracity)
  for (let i = 2; i < 190; i++) {
    const tpl = intracityTpls[(i - 2) % intracityTpls.length];
    const driver = vehiclePoolDrivers[i % vehiclePoolDrivers.length];
    addSeededRide({
      index: i,
      tpl,
      driver,
      subSliceMode: i % 3,
      isNightSlot: i % 4 === 3,
    });
  }

  // Generate 74 Intercity highway rides (total = 264 rides)
  const expresswayTpl = templates.find((t) => t.id === "ic_r2_station_panvel") || intercityTpls[0];
  addSeededRide({
    index: 190,
    fixedId: "22222222-2222-4222-8222-222222222203",
    tpl: expresswayTpl,
    driver: users[0],
    subSliceMode: 0,
    isNightSlot: true,
    forceFree: false,
  });

  for (let j = 1; j < 74; j++) {
    const idx = 190 + j;
    const tpl = intercityTpls[j % intercityTpls.length];
    const driver = vehiclePoolDrivers[(idx + 7) % vehiclePoolDrivers.length];
    addSeededRide({
      index: idx,
      tpl,
      driver,
      subSliceMode: j % 4 === 0 ? 1 : 0,
      isNightSlot: j % 4 === 2,
    });
  }

  // 5. 320 Bookings snapped directly onto each ride's real OSRM coordinates
  const tplMap = new Map(templates.map((t) => [t.id, t]));
  const riderUsers = users.filter((u) => u.role === "rider" || u.role === "both");
  const bookingStatuses: BookingStatus[] = [
    "completed", "completed", "accepted", "confirmed", "boarded", "in_progress", "requested", "cancelled",
  ];
  const bookings: RideBooking[] = [];

  for (let bIdx = 0; bIdx < 320; bIdx++) {
    const ride = rides[bIdx % rides.length];
    const tpl = tplMap.get(ride.templateId)!;
    const coords = tpl.polyline.coordinates.slice(ride.sliceStartIdx, ride.sliceEndIdx + 1);
    const pNode = coords[Math.min(coords.length - 2, Math.max(0, Math.floor(coords.length * 0.15)))];
    const dNode = coords[Math.min(coords.length - 1, Math.max(1, Math.floor(coords.length * 0.85)))];
    const passenger = bIdx === 0 ? users[2] : riderUsers[(bIdx + 3) % riderUsers.length];
    const status: BookingStatus = bIdx === 0 ? "confirmed" : bookingStatuses[bIdx % bookingStatuses.length];
    const pinVerified = status === "boarded" || status === "in_progress" || status === "completed";

    bookings.push({
      id: bIdx === 0 ? "23242ef1-9409-4505-a076-d5cd30b4ddb3" : deterministicUuid(`booking-${bIdx}`),
      rideId: ride.id,
      passengerId: passenger.id,
      pickupName: bIdx === 0 ? "Baner Balewadi, Pune" : `Near ${ride.originName}`,
      dropoffName: bIdx === 0 ? "Viman Nagar, Pune" : `Near ${ride.destName}`,
      pickup: { lat: pNode[1], lng: pNode[0] },
      dropoff: { lat: dNode[1], lng: dNode[0] },
      seatsBooked: 1,
      agreedFareInr: ride.isFree ? 0 : ride.pricePerSeatInr,
      boardingPin: bIdx === 0 ? "3173" : String(1000 + ((bIdx * 1777 + 231) % 8999)),
      pinVerified,
      guardianShareToken:
        bIdx === 0
          ? "2e73565a96618f2da1378d2e167028f2"
          : crypto.createHash("md5").update(`guardian-${bIdx}-${ride.id}`).digest("hex"),
      status,
      createdAt: new Date(baseNow - (bIdx % 96) * 3600_000).toISOString(),
    });
  }

  // 6. 220 In-App Chat Messages
  const messages: RideMessageRecord[] = [];
  const userById = new Map(users.map((u) => [u.id, u]));
  for (let m = 0; m < 220; m++) {
    const b = bookings[m % bookings.length];
    const ride = rides.find((r) => r.id === b.rideId) || rides[0];
    const sender = userById.get(m % 2 === 0 ? ride.driverId : b.passengerId) || users[0];
    messages.push({
      id: deterministicUuid(`msg-${m}`),
      rideId: ride.id,
      senderId: sender.id,
      senderName: sender.fullName,
      body: CHAT_SNIPPETS[m % CHAT_SNIPPETS.length],
      createdAt: new Date(baseNow - (220 - m) * 180_000).toISOString(),
    });
  }

  // 7. 48 Safety Events & Telemetry Logs
  const safetyEvents: SafetyEvent[] = [];
  const evTypes: SafetyEvent["eventType"][] = [
    "route_deviation",
    "prolonged_stop",
    "silent_checkin",
    "checkin_ok",
    "sos_alert",
  ];
  for (let s = 0; s < 48; s++) {
    const b = bookings[s * 3 % bookings.length];
    const evType = evTypes[s % evTypes.length];
    safetyEvents.push({
      id: deterministicUuid(`safety-${s}`),
      rideId: b.rideId,
      bookingId: b.id,
      eventType: evType,
      severity: evType === "sos_alert" ? "critical" : evType === "checkin_ok" ? "info" : "warning",
      lat: b.pickup.lat + (evType === "route_deviation" ? 0.006 : 0),
      lng: b.pickup.lng + (evType === "route_deviation" ? 0.006 : 0),
      details: {
        deviationMeters: evType === "route_deviation" ? 540 + (s % 6) * 120 : 18,
        stopDurationSec: evType === "prolonged_stop" ? 360 + (s % 5) * 45 : 0,
        note: evType === "sos_alert" ? "Simulated safety drill — verified safe by guardian" : "Automated telemetry audit",
      },
      resolved: true,
      createdAt: new Date(baseNow - (48 - s) * 1800_000).toISOString(),
    });
  }

  // 8. 210 Trust Reviews & AI Summaries
  const reviews: TrustReview[] = [];
  const tagPool = ["Punctual", "Safe Driver", "Clean Vehicle", "Polite", "Zero Detour"];
  for (let r = 0; r < 210; r++) {
    const b = bookings[r % bookings.length];
    const ride = rides.find((x) => x.id === b.rideId) || rides[0];
    const rating = r % 14 === 0 ? 4 : 5;
    reviews.push({
      id: deterministicUuid(`review-${r}`),
      rideId: ride.id,
      reviewerId: b.passengerId,
      revieweeId: ride.driverId,
      rating,
      tags: [tagPool[r % tagPool.length], tagPool[(r + 2) % tagPool.length]],
      comment: REVIEW_COMMENTS[r % REVIEW_COMMENTS.length],
      aiSummary: `Gemini Trust Summary: ${rating}/5 corridor ride (${ride.originName.split(",")[0]} → ${ride.destName.split(",")[0]}), zero unresolved anomalies.`,
      createdAt: new Date(baseNow - (r + 1) * 3600_000).toISOString(),
    });
  }

  const bundle: SeedBundle = {
    generatedAt: new Date().toISOString(),
    users,
    kyc,
    contacts,
    rides,
    bookings,
    messages,
    safetyEvents,
    reviews,
  };

  fs.mkdirSync(SEED_DATA_DIR, { recursive: true });
  fs.writeFileSync(BUNDLE_FILE, JSON.stringify(bundle), "utf8");
  return bundle;
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url))) {
  const refresh = process.argv.includes("--refresh-osrm");
  generateSeedBundle(refresh)
    .then((b) => {
      console.log(
        `Generated compact dataset in ${SEED_DATA_DIR}: users=${b.users.length}, kyc=${b.kyc.length}, contacts=${b.contacts.length}, rides=${b.rides.length}, bookings=${b.bookings.length}, messages=${b.messages.length}, safety=${b.safetyEvents.length}, reviews=${b.reviews.length}`
      );
    })
    .catch((err) => {
      console.error("Dataset generation failed:", err);
      process.exit(1);
    });
}
