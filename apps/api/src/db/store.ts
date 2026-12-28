import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { Pool } from "pg";
import {
  calculateFareCap,
  classifyTripType,
  closestPointOnRoadPolyline,
  isNightHour,
  matchAndSliceRoadCorridor,
  type BookingStatus,
  type EmergencyContact,
  type GeoJsonLineString,
  type LatLng,
  type MatchedRide,
  type RideBooking,
  type RideRecord,
  type SafetyEvent,
  type TripType,
  type TrustReview,
  type UserPublic,
  type VehicleType,
} from "@routeshare/shared";
import { loadExpandedSeedDbSync } from "./seed/loader.js";
import { fetchOsrmRoadDistanceTable } from "../services/osrm.js";

export interface StoredUser extends UserPublic {
  passwordHash: string;
}

export interface StoredKyc {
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

export interface RideMessage {
  id: string;
  rideId: string;
  senderId: string;
  senderName: string;
  body: string;
  createdAt: string;
}

interface MockDatabase {
  users: StoredUser[];
  kyc: StoredKyc[];
  contacts: EmergencyContact[];
  rides: RideRecord[];
  bookings: RideBooking[];
  messages: RideMessage[];
  safetyEvents: SafetyEvent[];
  reviews: TrustReview[];
}

const USE_MOCK_DB = process.env.USE_MOCK_DB !== "false";
const MOCK_FILE = path.resolve(process.cwd(), "data/mock-db.json");

let pool: Pool | null = null;
if (!USE_MOCK_DB && process.env.DATABASE_URL) {
  pool = new Pool({ connectionString: process.env.DATABASE_URL });
}

let cachedMock: MockDatabase | null = null;
let cachedMockMtime = 0;

function loadMock(): MockDatabase {
  try {
    if (fs.existsSync(MOCK_FILE)) {
      const mtime = fs.statSync(MOCK_FILE).mtimeMs;
      if (cachedMock && mtime === cachedMockMtime) return cachedMock;
      const parsed = JSON.parse(fs.readFileSync(MOCK_FILE, "utf8")) as MockDatabase;
      if (parsed.rides && parsed.rides.length > 0) {
        cachedMock = parsed;
        cachedMockMtime = mtime;
        return parsed;
      }
    }
  } catch {}

  // Zero-command cold boot: hydrate directly from compact seed dataset in apps/api/src/db/seed/data/
  const seedExpanded = loadExpandedSeedDbSync();
  if (seedExpanded) {
    saveMock(seedExpanded);
    return seedExpanded;
  }

  return {
    users: [],
    kyc: [],
    contacts: [],
    rides: [],
    bookings: [],
    messages: [],
    safetyEvents: [],
    reviews: [],
  };
}

function saveMock(data: MockDatabase) {
  fs.mkdirSync(path.dirname(MOCK_FILE), { recursive: true });
  fs.writeFileSync(MOCK_FILE, JSON.stringify(data), "utf8");
  cachedMock = data;
  try {
    cachedMockMtime = fs.statSync(MOCK_FILE).mtimeMs;
  } catch {
    cachedMockMtime = Date.now();
  }
}

function toPublicUser(u: StoredUser): UserPublic {
  const { passwordHash: _pw, ...pub } = u;
  return pub;
}

export const dbStore = {
  isMockMode: () => USE_MOCK_DB || !pool,

  async findUserByEmail(email: string): Promise<StoredUser | null> {
    const clean = email.trim().toLowerCase();
    if (pool) {
      const { rows } = await pool.query(`SELECT * FROM users WHERE LOWER(email) = $1 LIMIT 1`, [clean]);
      if (!rows[0]) return null;
      const r = rows[0];
      return {
        id: r.id,
        fullName: r.full_name,
        email: r.email,
        phone: r.phone,
        passwordHash: r.password_hash,
        gender: r.gender,
        role: r.role,
        avatarUrl: r.avatar_url || undefined,
        trustScore: Number(r.trust_score),
        totalRides: r.total_rides,
        co2SavedKg: Number(r.co2_saved_kg),
        fuelMoneySavedInr: Number(r.fuel_money_saved_inr),
        kycStatus: r.kyc_status,
        createdAt: r.created_at,
      };
    }
    const db = loadMock();
    return db.users.find((u) => u.email.toLowerCase() === clean) || null;
  },

  async findUserById(id: string): Promise<UserPublic | null> {
    if (pool) {
      const { rows } = await pool.query(`SELECT * FROM users WHERE id = $1 LIMIT 1`, [id]);
      if (!rows[0]) return null;
      const r = rows[0];
      return {
        id: r.id,
        fullName: r.full_name,
        email: r.email,
        phone: r.phone,
        gender: r.gender,
        role: r.role,
        avatarUrl: r.avatar_url || undefined,
        trustScore: Number(r.trust_score),
        totalRides: r.total_rides,
        co2SavedKg: Number(r.co2_saved_kg),
        fuelMoneySavedInr: Number(r.fuel_money_saved_inr),
        kycStatus: r.kyc_status,
        createdAt: r.created_at,
      };
    }
    const db = loadMock();
    const found = db.users.find((u) => u.id === id);
    return found ? toPublicUser(found) : null;
  },

  async createUser(input: {
    id?: string;
    fullName: string;
    email: string;
    phone: string;
    passwordHash: string;
    gender: UserPublic["gender"];
    role: UserPublic["role"];
    kycStatus?: UserPublic["kycStatus"];
  }): Promise<UserPublic> {
    const id = input.id || crypto.randomUUID();
    const now = new Date().toISOString();
    if (pool) {
      await pool.query(
        `INSERT INTO users (id, full_name, email, phone, password_hash, gender, role, kyc_status)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
        [id, input.fullName, input.email.toLowerCase(), input.phone, input.passwordHash, input.gender, input.role, input.kycStatus || "pending"]
      );
      return (await this.findUserById(id))!;
    }
    const db = loadMock();
    const user: StoredUser = {
      id,
      fullName: input.fullName,
      email: input.email.toLowerCase(),
      phone: input.phone,
      passwordHash: input.passwordHash,
      gender: input.gender,
      role: input.role,
      trustScore: 4.9,
      totalRides: 0,
      co2SavedKg: 0,
      fuelMoneySavedInr: 0,
      kycStatus: input.kycStatus || "pending",
      createdAt: now,
    };
    db.users.push(user);
    saveMock(db);
    return toPublicUser(user);
  },

  async updateUserProfile(userId: string, patch: Partial<Pick<UserPublic, "fullName" | "phone" | "gender" | "role" | "kycStatus">>): Promise<UserPublic | null> {
    if (pool) {
      await pool.query(
        `UPDATE users SET
          full_name = COALESCE($2, full_name),
          phone = COALESCE($3, phone),
          gender = COALESCE($4, gender),
          role = COALESCE($5, role),
          kyc_status = COALESCE($6, kyc_status)
         WHERE id = $1`,
        [userId, patch.fullName ?? null, patch.phone ?? null, patch.gender ?? null, patch.role ?? null, patch.kycStatus ?? null]
      );
      return this.findUserById(userId);
    }
    const db = loadMock();
    const u = db.users.find((x) => x.id === userId);
    if (!u) return null;
    Object.assign(u, patch);
    saveMock(db);
    return toPublicUser(u);
  },

  async saveKycVerification(record: Omit<StoredKyc, "id" | "verifiedAt">): Promise<StoredKyc> {
    const id = crypto.randomUUID();
    const verifiedAt = new Date().toISOString();
    if (pool) {
      await pool.query(
        `INSERT INTO kyc_verifications (id, user_id, doc_type, masked_doc_ref, vehicle_type, vehicle_number, vehicle_model, selfie_match_score, gemini_verification_json, status)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
        [id, record.userId, record.docType, record.maskedDocRef, record.vehicleType, record.vehicleNumber ?? null, record.vehicleModel ?? null, record.selfieMatchScore, JSON.stringify(record.geminiVerificationJson), record.status]
      );
      await this.updateUserProfile(record.userId, { kycStatus: "verified" });
      return { id, ...record, verifiedAt };
    }
    const db = loadMock();
    const item: StoredKyc = { id, ...record, verifiedAt };
    db.kyc.push(item);
    const u = db.users.find((x) => x.id === record.userId);
    if (u) u.kycStatus = "verified";
    saveMock(db);
    return item;
  },

  async listContacts(userId: string): Promise<EmergencyContact[]> {
    if (pool) {
      const { rows } = await pool.query(`SELECT * FROM emergency_contacts WHERE user_id = $1`, [userId]);
      return rows.map((r) => ({
        id: r.id,
        userId: r.user_id,
        name: r.name,
        phone: r.phone,
        relationship: r.relationship,
        notifyOnNightRide: r.notify_on_night_ride,
      }));
    }
    return loadMock().contacts.filter((c) => c.userId === userId);
  },

  async addContact(userId: string, data: Omit<EmergencyContact, "id" | "userId">): Promise<EmergencyContact> {
    const id = crypto.randomUUID();
    if (pool) {
      await pool.query(
        `INSERT INTO emergency_contacts (id, user_id, name, phone, relationship, notify_on_night_ride) VALUES ($1,$2,$3,$4,$5,$6)`,
        [id, userId, data.name, data.phone, data.relationship, data.notifyOnNightRide]
      );
      return { id, userId, ...data };
    }
    const db = loadMock();
    const c: EmergencyContact = { id, userId, ...data };
    db.contacts.push(c);
    saveMock(db);
    return c;
  },

  async deleteContact(userId: string, contactId: string): Promise<boolean> {
    if (pool) {
      const r = await pool.query(`DELETE FROM emergency_contacts WHERE id = $1 AND user_id = $2`, [contactId, userId]);
      return (r.rowCount || 0) > 0;
    }
    const db = loadMock();
    const before = db.contacts.length;
    db.contacts = db.contacts.filter((c) => !(c.id === contactId && c.userId === userId));
    saveMock(db);
    return db.contacts.length < before;
  },

  async createRide(input: {
    id?: string;
    driverId: string;
    tripType?: TripType;
    vehicleType: VehicleType;
    vehicleModel?: string;
    originName: string;
    destName: string;
    origin: LatLng;
    dest: LatLng;
    routePolyline: GeoJsonLineString;
    distanceKm: number;
    durationMin: number;
    departureTime: string;
    totalSeats: number;
    isFree: boolean;
    pricePerSeatInr: number;
    womenOnly: boolean;
    notes?: string;
  }): Promise<RideRecord> {
    const id = input.id || crypto.randomUUID();
    const tripType = classifyTripType(input.distanceKm, input.tripType);
    const cap = calculateFareCap(input.distanceKm, input.vehicleType, input.totalSeats);
    const enforcedPrice = input.isFree ? 0 : Math.min(cap.maxAllowedCapInr, Math.max(0, input.pricePerSeatInr));
    const nightFlag = isNightHour(input.departureTime);
    const now = new Date().toISOString();

    if (pool) {
      const wktLine = `LINESTRING(${input.routePolyline.coordinates.map(([lng, lat]) => `${lng} ${lat}`).join(",")})`;
      await pool.query(
        `INSERT INTO rides (id, driver_id, trip_type, vehicle_type, origin_name, dest_name, origin_geom, dest_geom, route_polyline, distance_km, duration_min, departure_time, total_seats, available_seats, is_free, price_per_seat_inr, max_allowed_cap_inr, women_only, is_night_ride, notes)
         VALUES ($1,$2,$3,$4,$5,$6, ST_SetSRID(ST_MakePoint($7,$8),4326)::geography, ST_SetSRID(ST_MakePoint($9,$10),4326)::geography, ST_GeomFromText($11,4326), $12,$13,$14,$15,$15,$16,$17,$18,$19,$20,$21)`,
        [
          id,
          input.driverId,
          tripType,
          input.vehicleType,
          input.originName,
          input.destName,
          input.origin.lng,
          input.origin.lat,
          input.dest.lng,
          input.dest.lat,
          wktLine,
          input.distanceKm,
          input.durationMin,
          input.departureTime,
          input.totalSeats,
          input.isFree,
          enforcedPrice,
          cap.maxAllowedCapInr,
          input.womenOnly,
          nightFlag,
          input.notes || null,
        ]
      );
      return (await this.getRideById(id))!;
    }

    const db = loadMock();
    const driver = db.users.find((u) => u.id === input.driverId);
    const kyc = db.kyc.find((k) => k.userId === input.driverId);
    const ride: RideRecord = {
      id,
      driverId: input.driverId,
      driver: driver ? toPublicUser(driver) : undefined,
      tripType,
      vehicleType: input.vehicleType,
      vehicleModel: input.vehicleModel || kyc?.vehicleModel || (input.vehicleType === "bike" ? "2-Wheeler" : "Private Sedan"),
      vehicleNumberMasked: kyc?.vehicleNumber,
      originName: input.originName,
      destName: input.destName,
      origin: input.origin,
      dest: input.dest,
      routePolyline: input.routePolyline,
      distanceKm: input.distanceKm,
      durationMin: input.durationMin,
      departureTime: input.departureTime,
      totalSeats: input.totalSeats,
      availableSeats: input.totalSeats,
      isFree: input.isFree,
      pricePerSeatInr: enforcedPrice,
      maxAllowedCapInr: cap.maxAllowedCapInr,
      womenOnly: input.womenOnly,
      isNightRide: nightFlag,
      notes: input.notes,
      status: "active",
      createdAt: now,
    };
    db.rides.unshift(ride);
    saveMock(db);
    return ride;
  },

  async getRideById(id: string): Promise<RideRecord | null> {
    if (pool) {
      const { rows } = await pool.query(
        `SELECT r.*, ST_AsGeoJSON(r.route_polyline)::json AS poly_json,
                ST_Y(r.origin_geom::geometry) AS olat, ST_X(r.origin_geom::geometry) AS olng,
                ST_Y(r.dest_geom::geometry) AS dlat, ST_X(r.dest_geom::geometry) AS dlng
         FROM rides r WHERE r.id = $1 LIMIT 1`,
        [id]
      );
      if (!rows[0]) return null;
      const r = rows[0];
      const driver = await this.findUserById(r.driver_id);
      return {
        id: r.id,
        driverId: r.driver_id,
        driver: driver || undefined,
        tripType: r.trip_type || classifyTripType(Number(r.distance_km)),
        vehicleType: r.vehicle_type,
        originName: r.origin_name,
        destName: r.dest_name,
        origin: { lat: Number(r.olat), lng: Number(r.olng) },
        dest: { lat: Number(r.dlat), lng: Number(r.dlng) },
        routePolyline: r.poly_json,
        distanceKm: Number(r.distance_km),
        durationMin: Number(r.duration_min),
        departureTime: r.departure_time,
        totalSeats: r.total_seats,
        availableSeats: r.available_seats,
        isFree: r.is_free,
        pricePerSeatInr: Number(r.price_per_seat_inr),
        maxAllowedCapInr: Number(r.max_allowed_cap_inr),
        womenOnly: r.women_only,
        isNightRide: r.is_night_ride,
        notes: r.notes || undefined,
        status: r.status,
        createdAt: r.created_at,
      };
    }
    const db = loadMock();
    const r = db.rides.find((x) => x.id === id);
    if (!r) return null;
    const driver = db.users.find((u) => u.id === r.driverId);
    return { ...r, driver: driver ? toPublicUser(driver) : r.driver };
  },

  async queryRidesNearbyOrCorridor(filters: {
    pickup?: LatLng;
    dropoff?: LatLng;
    radiusKm?: number;
    corridorMeters?: number;
    tripType?: "all" | "intracity" | "intercity";
    vehicleType?: string;
    freeOnly?: boolean;
    womenOnly?: boolean;
    verifiedOnly?: boolean;
    nightSafe?: boolean;
    destQuery?: string;
    sort?: "nearest_road" | "earliest" | "lowest_fare" | "highest_trust";
    page?: number;
    limit?: number;
  }): Promise<{
    rides: MatchedRide[];
    totalCount: number;
    page: number;
    limit: number;
    hasMore: boolean;
    countsByTripType: { all: number; intracity: number; intercity: number };
  }> {
    const radiusKm = Math.min(25, Math.max(0.5, filters.radiusKm ?? (filters.corridorMeters ? filters.corridorMeters / 1000 : 3)));
    const radiusMeters = Math.round(radiusKm * 1000);
    const corridorMeters = filters.corridorMeters ?? radiusMeters;
    const anchor = filters.pickup;
    let candidates: RideRecord[] = [];

    if (pool && anchor && filters.dropoff) {
      const { rows } = await pool.query(
        `SELECT id FROM rides
         WHERE status IN ('scheduled', 'active') AND available_seats > 0
           AND ST_DWithin(route_polyline::geography, ST_SetSRID(ST_MakePoint($1,$2),4326)::geography, $5)
           AND ST_DWithin(route_polyline::geography, ST_SetSRID(ST_MakePoint($3,$4),4326)::geography, $5)
           AND ST_LineLocatePoint(route_polyline, ST_SetSRID(ST_MakePoint($1,$2),4326))
             < ST_LineLocatePoint(route_polyline, ST_SetSRID(ST_MakePoint($3,$4),4326))`,
        [anchor.lng, anchor.lat, filters.dropoff.lng, filters.dropoff.lat, corridorMeters]
      );
      const loaded = await Promise.all(rows.map((r) => this.getRideById(r.id)));
      candidates = loaded.filter(Boolean) as RideRecord[];
    } else if (pool && anchor) {
      const { rows } = await pool.query(
        `SELECT id FROM rides
         WHERE status IN ('scheduled', 'active') AND available_seats > 0
           AND ST_DWithin(route_polyline::geography, ST_SetSRID(ST_MakePoint($1,$2),4326)::geography, $3)`,
        [anchor.lng, anchor.lat, radiusMeters]
      );
      const loaded = await Promise.all(rows.map((r) => this.getRideById(r.id)));
      candidates = loaded.filter(Boolean) as RideRecord[];
    } else if (pool) {
      const { rows } = await pool.query(
        `SELECT id FROM rides WHERE status IN ('scheduled', 'active') AND available_seats > 0 ORDER BY created_at DESC LIMIT 200`
      );
      const loaded = await Promise.all(rows.map((r) => this.getRideById(r.id)));
      candidates = loaded.filter(Boolean) as RideRecord[];
    } else {
      const db = loadMock();
      const userMap = new Map(db.users.map((u) => [u.id, toPublicUser(u)]));
      candidates = db.rides
        .filter((r) => (r.status === "active" || r.status === "scheduled") && r.availableSeats > 0)
        .map((r) => ({
          ...r,
          tripType: r.tripType || classifyTripType(r.distanceKm),
          driver: userMap.get(r.driverId) || r.driver,
        }));
    }

    const destQ = filters.destQuery?.trim().toLowerCase();
    const baseFiltered = candidates
      .filter((r) => (filters.vehicleType && filters.vehicleType !== "all" ? r.vehicleType === filters.vehicleType : true))
      .filter((r) => (filters.freeOnly ? r.isFree : true))
      .filter((r) => (filters.womenOnly ? r.womenOnly : true))
      .filter((r) => (filters.verifiedOnly ? r.driver?.kycStatus === "verified" : true))
      .filter((r) => (filters.nightSafe ? r.isNightRide || r.driver?.kycStatus === "verified" : true))
      .filter((r) =>
        destQ
          ? r.destName.toLowerCase().includes(destQ) ||
            r.originName.toLowerCase().includes(destQ) ||
            (r.notes || "").toLowerCase().includes(destQ)
          : true
      );

    // Apply spherical ST_DWithin / corridor slice filter in JS parity with PostGIS
    const spatiallyMatched: Array<{
      ride: RideRecord;
      matchPercent: number;
      detourKm: number;
      pickupWalkMeters: number;
      dropoffWalkMeters: number;
      sharedRouteRoadKm: number;
      snappedPickup: LatLng;
      snappedDropoff: LatLng;
      sharedSegmentPolyline: GeoJsonLineString;
      pickupDistMetersToLine: number;
    }> = [];

    for (const r of baseFiltered) {
      if (anchor && filters.dropoff) {
        const slice = matchAndSliceRoadCorridor(r.routePolyline, anchor, filters.dropoff, corridorMeters);
        if (!slice.matched) continue;
        spatiallyMatched.push({
          ride: r,
          matchPercent: slice.matchPercent,
          detourKm: Number(((slice.pickupDistMeters + slice.dropoffDistMeters) / 1000).toFixed(2)),
          pickupWalkMeters: slice.pickupDistMeters,
          dropoffWalkMeters: slice.dropoffDistMeters,
          sharedRouteRoadKm: slice.sharedRouteRoadKm || r.distanceKm,
          snappedPickup: slice.snappedPickup,
          snappedDropoff: slice.snappedDropoff,
          sharedSegmentPolyline: slice.sharedSegmentPolyline,
          pickupDistMetersToLine: slice.pickupDistMeters,
        });
      } else if (anchor) {
        const snap = closestPointOnRoadPolyline(r.routePolyline, anchor);
        if (snap.distMeters > radiusMeters) continue;
        spatiallyMatched.push({
          ride: r,
          matchPercent: 100,
          detourKm: Number((snap.distMeters / 1000).toFixed(2)),
          pickupWalkMeters: snap.distMeters,
          dropoffWalkMeters: 0,
          sharedRouteRoadKm: r.distanceKm,
          snappedPickup: snap.snapped,
          snappedDropoff: r.dest,
          sharedSegmentPolyline: r.routePolyline,
          pickupDistMetersToLine: snap.distMeters,
        });
      } else {
        spatiallyMatched.push({
          ride: r,
          matchPercent: 100,
          detourKm: 0,
          pickupWalkMeters: 0,
          dropoffWalkMeters: 0,
          sharedRouteRoadKm: r.distanceKm,
          snappedPickup: r.origin,
          snappedDropoff: r.dest,
          sharedSegmentPolyline: r.routePolyline,
          pickupDistMetersToLine: 0,
        });
      }
    }

    const countsByTripType = {
      all: spatiallyMatched.length,
      intracity: spatiallyMatched.filter((x) => x.ride.tripType === "intracity").length,
      intercity: spatiallyMatched.filter((x) => x.ride.tripType === "intercity").length,
    };

    const tripFiltered =
      filters.tripType && filters.tripType !== "all"
        ? spatiallyMatched.filter((x) => x.ride.tripType === filters.tripType)
        : spatiallyMatched;

    // Fetch true OSRM road distances for every matched ride's snapped pickup point via /table/v1/driving
    const roadTable = anchor
      ? await fetchOsrmRoadDistanceTable(
          anchor,
          tripFiltered.map((x) => x.snappedPickup)
        )
      : tripFiltered.map(() => ({ roadKm: 0, estimated: false }));

    const hydrated: MatchedRide[] = tripFiltered.map((item, idx) => {
      const roadInfo = roadTable[idx];
      return {
        ...item.ride,
        matchPercent: item.matchPercent,
        detourKm: item.detourKm,
        pickupWalkMeters: item.pickupWalkMeters,
        dropoffWalkMeters: item.dropoffWalkMeters,
        pickupRoadKm: roadInfo.roadKm,
        pickupRoadEstimated: roadInfo.estimated,
        sharedRouteRoadKm: item.sharedRouteRoadKm,
        totalRouteRoadKm: item.ride.distanceKm,
        pickupDistMetersToLine: item.pickupDistMetersToLine,
        insideRadius: item.pickupDistMetersToLine <= radiusMeters,
        snappedPickup: item.snappedPickup,
        snappedDropoff: item.snappedDropoff,
        sharedSegmentPolyline: item.sharedSegmentPolyline,
      };
    });

    const sortMode = filters.sort || (anchor ? "nearest_road" : "earliest");
    hydrated.sort((a, b) => {
      if (sortMode === "lowest_fare") {
        const fa = a.isFree ? 0 : a.pricePerSeatInr;
        const fb = b.isFree ? 0 : b.pricePerSeatInr;
        if (fa !== fb) return fa - fb;
        return a.pickupRoadKm - b.pickupRoadKm;
      }
      if (sortMode === "highest_trust") {
        const ta = a.driver?.trustScore ?? 4.9;
        const tb = b.driver?.trustScore ?? 4.9;
        if (tb !== ta) return tb - ta;
        return a.pickupRoadKm - b.pickupRoadKm;
      }
      if (sortMode === "earliest") {
        return new Date(a.departureTime).getTime() - new Date(b.departureTime).getTime();
      }
      // nearest_road default
      if (a.pickupRoadKm !== b.pickupRoadKm) return a.pickupRoadKm - b.pickupRoadKm;
      if (b.matchPercent !== a.matchPercent) return b.matchPercent - a.matchPercent;
      return new Date(a.departureTime).getTime() - new Date(b.departureTime).getTime();
    });

    const page = Math.max(1, filters.page ?? 1);
    const limit = Math.min(50, Math.max(1, filters.limit ?? 12));
    const startIdx = (page - 1) * limit;
    const paged = hydrated.slice(startIdx, startIdx + limit);

    return {
      rides: paged,
      totalCount: hydrated.length,
      page,
      limit,
      hasMore: startIdx + paged.length < hydrated.length,
      countsByTripType,
    };
  },

  async matchRides(filters: {
    pickup?: LatLng;
    dropoff?: LatLng;
    corridorMeters?: number;
    vehicleType?: string;
    freeOnly?: boolean;
    womenOnly?: boolean;
    verifiedOnly?: boolean;
    nightSafe?: boolean;
  }): Promise<MatchedRide[]> {
    const res = await this.queryRidesNearbyOrCorridor({
      ...filters,
      limit: 50,
      page: 1,
    });
    return res.rides;
  },

  async createBooking(input: {
    rideId: string;
    passengerId: string;
    pickupName: string;
    dropoffName: string;
    pickup: LatLng;
    dropoff: LatLng;
    seatsBooked: number;
  }): Promise<RideBooking> {
    const ride = await this.getRideById(input.rideId);
    if (!ride) throw new Error("Ride not found");
    if (ride.availableSeats < input.seatsBooked) throw new Error("Not enough seats available");

    const id = crypto.randomUUID();
    const boardingPin = String(crypto.randomInt(1000, 9999));
    const guardianShareToken = crypto.randomBytes(16).toString("hex");
    const agreedFareInr = ride.isFree ? 0 : ride.pricePerSeatInr * input.seatsBooked;
    const now = new Date().toISOString();

    if (pool) {
      await pool.query(
        `INSERT INTO ride_bookings (id, ride_id, passenger_id, pickup_name, dropoff_name, pickup_geom, dropoff_geom, seats_booked, agreed_fare_inr, boarding_pin, guardian_share_token)
         VALUES ($1,$2,$3,$4,$5, ST_SetSRID(ST_MakePoint($6,$7),4326)::geography, ST_SetSRID(ST_MakePoint($8,$9),4326)::geography, $10,$11,$12,$13)`,
        [id, input.rideId, input.passengerId, input.pickupName, input.dropoffName, input.pickup.lng, input.pickup.lat, input.dropoff.lng, input.dropoff.lat, input.seatsBooked, agreedFareInr, boardingPin, guardianShareToken]
      );
      await pool.query(`UPDATE rides SET available_seats = available_seats - $2 WHERE id = $1`, [input.rideId, input.seatsBooked]);
      return (await this.getBookingById(id))!;
    }

    const db = loadMock();
    const r = db.rides.find((x) => x.id === input.rideId);
    if (r) r.availableSeats = Math.max(0, r.availableSeats - input.seatsBooked);
    const passenger = db.users.find((u) => u.id === input.passengerId);
    const booking: RideBooking = {
      id,
      rideId: input.rideId,
      ride,
      passengerId: input.passengerId,
      passenger: passenger ? toPublicUser(passenger) : undefined,
      pickupName: input.pickupName,
      dropoffName: input.dropoffName,
      pickup: input.pickup,
      dropoff: input.dropoff,
      seatsBooked: input.seatsBooked,
      agreedFareInr,
      boardingPin,
      pinVerified: false,
      guardianShareToken,
      status: "confirmed",
      createdAt: now,
    };
    db.bookings.unshift(booking);
    saveMock(db);
    return booking;
  },

  async getBookingById(id: string): Promise<RideBooking | null> {
    if (pool) {
      const { rows } = await pool.query(
        `SELECT b.*, ST_Y(b.pickup_geom::geometry) AS plat, ST_X(b.pickup_geom::geometry) AS plng,
                ST_Y(b.dropoff_geom::geometry) AS dlat, ST_X(b.dropoff_geom::geometry) AS dlng
         FROM ride_bookings b WHERE b.id = $1 LIMIT 1`,
        [id]
      );
      if (!rows[0]) return null;
      const b = rows[0];
      const [ride, passenger] = await Promise.all([this.getRideById(b.ride_id), this.findUserById(b.passenger_id)]);
      return {
        id: b.id,
        rideId: b.ride_id,
        ride: ride || undefined,
        passengerId: b.passenger_id,
        passenger: passenger || undefined,
        pickupName: b.pickup_name,
        dropoffName: b.dropoff_name,
        pickup: { lat: Number(b.plat), lng: Number(b.plng) },
        dropoff: { lat: Number(b.dlat), lng: Number(b.dlng) },
        seatsBooked: b.seats_booked,
        agreedFareInr: Number(b.agreed_fare_inr),
        boardingPin: b.boarding_pin,
        pinVerified: b.pin_verified,
        guardianShareToken: b.guardian_share_token,
        status: b.status,
        createdAt: b.created_at,
      };
    }
    const db = loadMock();
    const b = db.bookings.find((x) => x.id === id);
    if (!b) return null;
    const ride = await this.getRideById(b.rideId);
    const passenger = db.users.find((u) => u.id === b.passengerId);
    return { ...b, ride: ride || b.ride, passenger: passenger ? toPublicUser(passenger) : b.passenger };
  },

  async getBookingByGuardianToken(token: string): Promise<RideBooking | null> {
    if (pool) {
      const { rows } = await pool.query(`SELECT id FROM ride_bookings WHERE guardian_share_token = $1 LIMIT 1`, [token]);
      if (!rows[0]) return null;
      return this.getBookingById(rows[0].id);
    }
    const db = loadMock();
    const b = db.bookings.find((x) => x.guardianShareToken === token);
    return b ? this.getBookingById(b.id) : null;
  },

  async listBookingsForUser(userId: string): Promise<RideBooking[]> {
    if (pool) {
      const { rows } = await pool.query(`SELECT id FROM ride_bookings WHERE passenger_id = $1 ORDER BY created_at DESC`, [userId]);
      return (await Promise.all(rows.map((r) => this.getBookingById(r.id)))).filter(Boolean) as RideBooking[];
    }
    const db = loadMock();
    const filtered = db.bookings.filter((b) => b.passengerId === userId || b.ride?.driverId === userId);
    return (await Promise.all(filtered.map((b) => this.getBookingById(b.id)))).filter(Boolean) as RideBooking[];
  },

  async updateBookingStatus(id: string, status: BookingStatus): Promise<RideBooking | null> {
    if (pool) {
      await pool.query(`UPDATE ride_bookings SET status = $2 WHERE id = $1`, [id, status]);
      return this.getBookingById(id);
    }
    const db = loadMock();
    const b = db.bookings.find((x) => x.id === id);
    if (!b) return null;
    b.status = status;
    if (status === "completed") {
      const ride = db.rides.find((r) => r.id === b.rideId);
      const passenger = db.users.find((u) => u.id === b.passengerId);
      const driver = ride ? db.users.find((u) => u.id === ride.driverId) : null;
      if (ride && passenger) {
        const cap = calculateFareCap(ride.distanceKm, ride.vehicleType, ride.totalSeats);
        const saved = Math.max(0, cap.commercialFareInr - b.agreedFareInr);
        passenger.fuelMoneySavedInr += saved;
        passenger.co2SavedKg = Number((passenger.co2SavedKg + cap.co2EstimateKg).toFixed(2));
        passenger.totalRides += 1;
      }
      if (driver) driver.totalRides += 1;
    }
    saveMock(db);
    return this.getBookingById(id);
  },

  async verifyBookingPin(id: string, pin: string): Promise<{ verified: boolean; booking: RideBooking | null }> {
    const booking = await this.getBookingById(id);
    if (!booking) return { verified: false, booking: null };
    if (booking.boardingPin !== pin) return { verified: false, booking };
    if (pool) {
      await pool.query(`UPDATE ride_bookings SET pin_verified = TRUE, status = 'in_progress' WHERE id = $1`, [id]);
    } else {
      const db = loadMock();
      const b = db.bookings.find((x) => x.id === id);
      if (b) {
        b.pinVerified = true;
        b.status = "in_progress";
        saveMock(db);
      }
    }
    return { verified: true, booking: await this.getBookingById(id) };
  },

  async addRideMessage(rideId: string, senderId: string, senderName: string, body: string): Promise<RideMessage> {
    const msg: RideMessage = { id: crypto.randomUUID(), rideId, senderId, senderName, body, createdAt: new Date().toISOString() };
    if (pool) {
      await pool.query(`INSERT INTO ride_messages (id, ride_id, sender_id, body) VALUES ($1,$2,$3,$4)`, [msg.id, rideId, senderId, body]);
      return msg;
    }
    const db = loadMock();
    db.messages.push(msg);
    saveMock(db);
    return msg;
  },

  async listRideMessages(rideId: string): Promise<RideMessage[]> {
    if (pool) {
      const { rows } = await pool.query(
        `SELECT m.*, u.full_name FROM ride_messages m JOIN users u ON m.sender_id = u.id WHERE m.ride_id = $1 ORDER BY m.created_at ASC`,
        [rideId]
      );
      return rows.map((r) => ({ id: r.id, rideId: r.ride_id, senderId: r.sender_id, senderName: r.full_name, body: r.body, createdAt: r.created_at }));
    }
    return loadMock().messages.filter((m) => m.rideId === rideId);
  },

  async createSafetyEvent(input: Omit<SafetyEvent, "id" | "createdAt">): Promise<SafetyEvent> {
    const ev: SafetyEvent = { id: crypto.randomUUID(), ...input, createdAt: new Date().toISOString() };
    if (pool) {
      await pool.query(
        `INSERT INTO safety_events (id, ride_id, booking_id, event_type, severity, lat, lng, details_json, resolved) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
        [ev.id, ev.rideId, ev.bookingId ?? null, ev.eventType, ev.severity, ev.lat, ev.lng, JSON.stringify(ev.details), ev.resolved]
      );
      return ev;
    }
    const db = loadMock();
    db.safetyEvents.unshift(ev);
    saveMock(db);
    return ev;
  },

  async listSafetyEvents(rideId: string): Promise<SafetyEvent[]> {
    if (pool) {
      const { rows } = await pool.query(`SELECT * FROM safety_events WHERE ride_id = $1 ORDER BY created_at DESC LIMIT 20`, [rideId]);
      return rows.map((r) => ({
        id: r.id,
        rideId: r.ride_id,
        bookingId: r.booking_id || undefined,
        eventType: r.event_type,
        severity: r.severity,
        lat: Number(r.lat),
        lng: Number(r.lng),
        details: r.details_json,
        resolved: r.resolved,
        createdAt: r.created_at,
      }));
    }
    return loadMock().safetyEvents.filter((e) => e.rideId === rideId);
  },

  async addReview(input: Omit<TrustReview, "id" | "createdAt">): Promise<TrustReview> {
    const rev: TrustReview = { id: crypto.randomUUID(), ...input, createdAt: new Date().toISOString() };
    if (pool) {
      await pool.query(
        `INSERT INTO trust_reviews (id, ride_id, reviewer_id, reviewee_id, rating, tags, comment, ai_summary) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
        [rev.id, rev.rideId, rev.reviewerId, rev.revieweeId, rev.rating, JSON.stringify(rev.tags), rev.comment, rev.aiSummary]
      );
      return rev;
    }
    const db = loadMock();
    db.reviews.unshift(rev);
    const target = db.users.find((u) => u.id === rev.revieweeId);
    if (target) {
      const all = db.reviews.filter((x) => x.revieweeId === target.id);
      target.trustScore = Number((all.reduce((s, x) => s + x.rating, 0) / all.length).toFixed(2));
    }
    saveMock(db);
    return rev;
  },

  async listReviewsForUser(userId: string): Promise<TrustReview[]> {
    if (pool) {
      const { rows } = await pool.query(`SELECT * FROM trust_reviews WHERE reviewee_id = $1 OR reviewer_id = $1 ORDER BY created_at DESC`, [userId]);
      return rows.map((r) => ({
        id: r.id,
        rideId: r.ride_id,
        reviewerId: r.reviewer_id,
        revieweeId: r.reviewee_id,
        rating: r.rating,
        tags: r.tags,
        comment: r.comment,
        aiSummary: r.ai_summary,
        createdAt: r.created_at,
      }));
    }
    return loadMock().reviews.filter((r) => r.revieweeId === userId || r.reviewerId === userId);
  },
};
