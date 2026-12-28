# RouteShare — System Design & Geospatial Architecture

## 1. High-Level Architecture

```
┌───────────────────────────┐       HTTPS / REST       ┌────────────────────────────────┐
│   apps/web (Next.js PWA)  │ ◄──────────────────────► │  apps/api (Express + Zod TS)   │
│  React 18 • Tailwind CSS  │                          │  JWT Auth • Rate Limit • CORS  │
│  Framer Motion • Recharts │ ◄───── Socket.io WS ───► │  Socket.io Rooms & Telemetry   │
│  Leaflet (OSM + OSRM)     │                          └──────────┬──────────┬──────────┘
└───────────────────────────┘                                     │          │
                                                ┌─────────────────▼──┐   ┌───▼──────────────────┐
                                                │ PostgreSQL 16 +    │   │ External Open-Source │
                                                │ PostGIS 3.4 (GIST) │   │ + AI Services        │
                                                │ (or USE_MOCK_DB)   │   │ • OSRM Road Routing  │
                                                └────────────────────┘   │ • Nominatim Search   │
                                                                         │ • Gemini Multimodal  │
                                                                         └──────────────────────┘
```

## 2. Database ER Schema & Spatial Indexes
All geometry/geography columns in `apps/api/src/db/migrations/001_init.sql` use WGS84 (`SRID 4326`) with `USING GIST` spatial indexes:
- `users` (`id` PK, `email` UNIQUE, `phone`, `password_hash`, `kyc_status`, `trust_score`, `co2_saved_kg`, `fuel_money_saved_inr`)
- `kyc_verifications` (`id` PK, `user_id` FK → `users.id`, `doc_type`, `masked_doc_ref` — **never raw ID**, `vehicle_type`, `vehicle_number`, `selfie_match_score`, `gemini_verification_json`)
- `emergency_contacts` (`id` PK, `user_id` FK → `users.id`, `name`, `phone`, `relationship`, `notify_on_night_ride`)
- `rides` (`id` PK, `driver_id` FK → `users.id`, `origin_geom` Point(4326) GIST, `dest_geom` Point(4326) GIST, `route_polyline` LineString(4326) GIST, `price_per_seat_inr`, `max_allowed_cap_inr`, `women_only`, `is_night_ride`)
- `ride_bookings` (`id` PK, `ride_id` FK → `rides.id`, `passenger_id` FK → `users.id`, `pickup_geom` Point(4326) GIST, `dropoff_geom` Point(4326) GIST, `boarding_pin` CHAR(4), `guardian_share_token` UNIQUE)
- `ride_messages` (`id` PK, `ride_id` FK → `rides.id`, `sender_id` FK → `users.id`, `body`)
- `safety_events` (`id` PK, `ride_id` FK → `rides.id`, `booking_id` FK → `ride_bookings.id`, `event_type`, `severity`, `lat`, `lng`, `details_json`)
- `trust_reviews` (`id` PK, `ride_id` FK → `rides.id`, `reviewer_id` FK → `users.id`, `reviewee_id` FK → `users.id`, `rating`, `tags`, `ai_summary`)

## 3. Street-Wise Corridor Matching (`ST_DWithin` + `ST_LineLocatePoint`)
1. Every ride stores a **full OSRM road-following GeoJSON `LineString`** (`overview=full&geometries=geojson&steps=true`)—never straight lines.
2. When a passenger searches `pickup -> dropoff`:
   - `POST /api/geo/route` computes the passenger's own OSRM road route.
   - `GET /api/rides/match` filters candidate driver routes via PostGIS:
     ```sql
     WHERE ST_DWithin(route_polyline::geography, ST_SetSRID(ST_MakePoint($pickupLng, $pickupLat), 4326)::geography, $corridorMeters)
       AND ST_DWithin(route_polyline::geography, ST_SetSRID(ST_MakePoint($dropoffLng, $dropoffLat), 4326)::geography, $corridorMeters)
       AND ST_LineLocatePoint(route_polyline, ST_SetSRID(ST_MakePoint($pickupLng, $pickupLat), 4326))
         < ST_LineLocatePoint(route_polyline, ST_SetSRID(ST_MakePoint($dropoffLng, $dropoffLat), 4326))
     ```
   - The matched segment is **sliced directly from the driver's OSRM road coordinates** between the nearest vertex indices to pickup and drop-off, ensuring the highlighted emerald match layer hugs real streets.

## 4. Security & Cost-Sharing Compliance Model
- **Authentication:** `bcryptjs` (cost 10) password hashing + HS256 JWT (`Authorization: Bearer <token>`), protected by `helmet` and `express-rate-limit`.
- **Fuel-Cost Cap Enforcement:** Server recalculates `max_allowed_cap_inr <= 0.50 * commercial_fare_inr` on `POST /api/rides` and rejects or clamps any price exceeding the cap.
- **Public-Repo & KYC Hygiene:** Only masked references (e.g., `XXXX-XXXX-4821`) are stored in `kyc_verifications.masked_doc_ref`; uploads are excluded via `.gitignore`.
- **Boarding & Night Safety:** 4-digit PIN checked server-side (`POST /api/bookings/:id/verify-pin`); auto-tags night rides between `20:00` and `06:00`; road-polyline perpendicular deviation > `400m` or stop > `300s` triggers `safety:alert` silent check-in and SOS escalation.

## 5. Socket.io Real-Time Contract
- **Room Naming:** `ride:{rideId}` and `guardian:{guardianShareToken}`
- **Client → Server:**
  - `ride:join` `{ rideId }`
  - `ride:leave` `{ rideId }`
  - `location:update` `{ rideId, bookingId?, lat, lng, speedKmh, stopDurationSec, timestamp }`
  - `chat:message` `{ rideId, body }`
  - `safety:checkin_response` `{ rideId, bookingId, safe: boolean }`
- **Server → Client:**
  - `location:update` `{ rideId, lat, lng, speedKmh, deviationMeters, anomalyStatus, timestamp }`
  - `booking:updated` `{ booking }`
  - `chat:message` `{ id, rideId, senderId, senderName, body, createdAt }`
  - `safety:alert` `{ id, rideId, bookingId, eventType, severity, message, lat, lng, createdAt }`
  - `sos:triggered` `{ event, emergencyLinks, guardianUrl }`
- **Reconnect Handling:** Clients automatically re-emit `ride:join` on `socket.on("connect")` so active rides survive transient mobile network drops.
