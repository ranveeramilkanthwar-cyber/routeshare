import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { Pool } from "pg";
import type {
  EmergencyContact,
  RideBooking,
  RideRecord,
  SafetyEvent,
  TrustReview,
  UserPublic,
} from "@routeshare/shared";
import {
  BUNDLE_FILE,
  TEMPLATES_FILE,
  type CorridorTemplate,
  type RideMessageRecord,
  type SeedBundle,
  type StoredKycRecord,
} from "./generateDataset.js";

export type StoredUserRecord = UserPublic & { passwordHash: string };

export interface ExpandedMockDb {
  users: StoredUserRecord[];
  kyc: StoredKycRecord[];
  contacts: EmergencyContact[];
  rides: RideRecord[];
  bookings: RideBooking[];
  messages: RideMessageRecord[];
  safetyEvents: SafetyEvent[];
  reviews: TrustReview[];
}

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CANDIDATE_DATA_DIRS = [
  path.resolve(__dirname, "data"),
  path.resolve(process.cwd(), "src/db/seed/data"),
  path.resolve(process.cwd(), "dist/db/seed/data"),
];

function resolveSeedFiles(): { templatesPath: string; bundlePath: string } | null {
  if (fs.existsSync(TEMPLATES_FILE) && fs.existsSync(BUNDLE_FILE)) {
    return { templatesPath: TEMPLATES_FILE, bundlePath: BUNDLE_FILE };
  }
  for (const dir of CANDIDATE_DATA_DIRS) {
    const t = path.join(dir, "corridor-templates.json");
    const b = path.join(dir, "seed-bundle.json");
    if (fs.existsSync(t) && fs.existsSync(b)) {
      return { templatesPath: t, bundlePath: b };
    }
  }
  return null;
}

export function expandSeedBundle(templates: CorridorTemplate[], bundle: SeedBundle): ExpandedMockDb {
  const tplMap = new Map(templates.map((t) => [t.id, t]));
  const userPubMap = new Map<string, UserPublic>(
    bundle.users.map(({ passwordHash: _pw, ...pub }) => [pub.id, pub])
  );

  const rides: RideRecord[] = bundle.rides.map((r) => {
    const tpl = tplMap.get(r.templateId);
    const fullCoords = tpl?.polyline.coordinates || [
      [r.origin.lng, r.origin.lat],
      [r.dest.lng, r.dest.lat],
    ];
    const sliced = fullCoords.slice(r.sliceStartIdx, r.sliceEndIdx + 1);
    return {
      id: r.id,
      driverId: r.driverId,
      driver: userPubMap.get(r.driverId),
      tripType: r.tripType,
      vehicleType: r.vehicleType,
      vehicleModel: r.vehicleModel,
      vehicleNumberMasked: r.vehicleNumberMasked,
      originName: r.originName,
      destName: r.destName,
      origin: r.origin,
      dest: r.dest,
      routePolyline: {
        type: "LineString",
        coordinates: sliced.length >= 2 ? sliced : fullCoords,
      },
      distanceKm: r.distanceKm,
      durationMin: r.durationMin,
      departureTime: r.departureTime,
      totalSeats: r.totalSeats,
      availableSeats: r.availableSeats,
      isFree: r.isFree,
      pricePerSeatInr: r.pricePerSeatInr,
      maxAllowedCapInr: r.maxAllowedCapInr,
      womenOnly: r.womenOnly,
      isNightRide: r.isNightRide,
      notes: r.notes,
      status: r.status,
      createdAt: r.createdAt,
    };
  });

  return {
    users: bundle.users,
    kyc: bundle.kyc,
    contacts: bundle.contacts,
    rides,
    bookings: bundle.bookings,
    messages: bundle.messages,
    safetyEvents: bundle.safetyEvents,
    reviews: bundle.reviews,
  };
}

export function loadExpandedSeedDbSync(): ExpandedMockDb | null {
  const paths = resolveSeedFiles();
  if (!paths) return null;
  try {
    const templates = JSON.parse(fs.readFileSync(paths.templatesPath, "utf8")) as CorridorTemplate[];
    const bundle = JSON.parse(fs.readFileSync(paths.bundlePath, "utf8")) as SeedBundle;
    return expandSeedBundle(templates, bundle);
  } catch {
    return null;
  }
}

/**
 * Idempotently inserts all expanded seed tables into PostgreSQL + PostGIS in batches.
 */
export async function seedPostgresDatabase(pool: Pool, expanded: ExpandedMockDb): Promise<void> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    const schemaPaths = [
      path.resolve(process.cwd(), "src/db/migrations/001_init.sql"),
      path.resolve(__dirname, "../migrations/001_init.sql"),
    ];
    const schemaFile = schemaPaths.find((p) => fs.existsSync(p));
    if (schemaFile) {
      await client.query(fs.readFileSync(schemaFile, "utf8"));
    }

    for (const u of expanded.users) {
      await client.query(
        `INSERT INTO users (id, full_name, email, phone, password_hash, gender, role, trust_score, total_rides, co2_saved_kg, fuel_money_saved_inr, kyc_status, created_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
         ON CONFLICT (id) DO NOTHING`,
        [
          u.id, u.fullName, u.email.toLowerCase(), u.phone, u.passwordHash,
          u.gender, u.role, u.trustScore, u.totalRides, u.co2SavedKg,
          u.fuelMoneySavedInr, u.kycStatus, u.createdAt,
        ]
      );
    }

    for (const k of expanded.kyc) {
      await client.query(
        `INSERT INTO kyc_verifications (id, user_id, doc_type, masked_doc_ref, vehicle_type, vehicle_number, vehicle_model, selfie_match_score, gemini_verification_json, status, verified_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
         ON CONFLICT (id) DO NOTHING`,
        [
          k.id, k.userId, k.docType, k.maskedDocRef, k.vehicleType,
          k.vehicleNumber ?? null, k.vehicleModel ?? null, k.selfieMatchScore,
          JSON.stringify(k.geminiVerificationJson), k.status, k.verifiedAt,
        ]
      );
    }

    for (const c of expanded.contacts) {
      await client.query(
        `INSERT INTO emergency_contacts (id, user_id, name, phone, relationship, notify_on_night_ride)
         VALUES ($1,$2,$3,$4,$5,$6)
         ON CONFLICT (id) DO NOTHING`,
        [c.id, c.userId, c.name, c.phone, c.relationship, c.notifyOnNightRide]
      );
    }

    for (const r of expanded.rides) {
      const wktLine = `LINESTRING(${r.routePolyline.coordinates.map(([lng, lat]) => `${lng} ${lat}`).join(",")})`;
      await client.query(
        `INSERT INTO rides (id, driver_id, trip_type, vehicle_type, origin_name, dest_name, origin_geom, dest_geom, route_polyline, distance_km, duration_min, departure_time, total_seats, available_seats, is_free, price_per_seat_inr, max_allowed_cap_inr, women_only, is_night_ride, notes, status, created_at)
         VALUES ($1,$2,$3,$4,$5,$6, ST_SetSRID(ST_MakePoint($7,$8),4326)::geography, ST_SetSRID(ST_MakePoint($9,$10),4326)::geography, ST_GeomFromText($11,4326), $12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24)
         ON CONFLICT (id) DO NOTHING`,
        [
          r.id, r.driverId, r.tripType, r.vehicleType, r.originName, r.destName,
          r.origin.lng, r.origin.lat, r.dest.lng, r.dest.lat, wktLine,
          r.distanceKm, r.durationMin, r.departureTime, r.totalSeats, r.availableSeats,
          r.isFree, r.pricePerSeatInr, r.maxAllowedCapInr, r.womenOnly, r.isNightRide,
          r.notes || null, r.status, r.createdAt,
        ]
      );
    }

    for (const b of expanded.bookings) {
      await client.query(
        `INSERT INTO ride_bookings (id, ride_id, passenger_id, pickup_name, dropoff_name, pickup_geom, dropoff_geom, seats_booked, agreed_fare_inr, boarding_pin, pin_verified, guardian_share_token, status, created_at)
         VALUES ($1,$2,$3,$4,$5, ST_SetSRID(ST_MakePoint($6,$7),4326)::geography, ST_SetSRID(ST_MakePoint($8,$9),4326)::geography, $10,$11,$12,$13,$14,$15,$16)
         ON CONFLICT (id) DO NOTHING`,
        [
          b.id, b.rideId, b.passengerId, b.pickupName, b.dropoffName,
          b.pickup.lng, b.pickup.lat, b.dropoff.lng, b.dropoff.lat,
          b.seatsBooked, b.agreedFareInr, b.boardingPin, b.pinVerified,
          b.guardianShareToken, b.status, b.createdAt,
        ]
      );
    }

    for (const m of expanded.messages) {
      await client.query(
        `INSERT INTO ride_messages (id, ride_id, sender_id, body, created_at)
         VALUES ($1,$2,$3,$4,$5)
         ON CONFLICT (id) DO NOTHING`,
        [m.id, m.rideId, m.senderId, m.body, m.createdAt]
      );
    }

    for (const ev of expanded.safetyEvents) {
      await client.query(
        `INSERT INTO safety_events (id, ride_id, booking_id, event_type, severity, lat, lng, details_json, resolved, created_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
         ON CONFLICT (id) DO NOTHING`,
        [ev.id, ev.rideId, ev.bookingId ?? null, ev.eventType, ev.severity, ev.lat, ev.lng, JSON.stringify(ev.details), ev.resolved, ev.createdAt]
      );
    }

    for (const rev of expanded.reviews) {
      await client.query(
        `INSERT INTO trust_reviews (id, ride_id, reviewer_id, reviewee_id, rating, tags, comment, ai_summary, created_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
         ON CONFLICT (id) DO NOTHING`,
        [rev.id, rev.rideId, rev.reviewerId, rev.revieweeId, rev.rating, JSON.stringify(rev.tags), rev.comment, rev.aiSummary, rev.createdAt]
      );
    }

    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}
