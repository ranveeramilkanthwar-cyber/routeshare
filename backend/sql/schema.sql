-- RouteShare PostgreSQL + PostGIS Spatial Schema
-- Enables 24/7 corridor polyline matching, dual-sided KYC, and night-safety telemetry

CREATE EXTENSION IF NOT EXISTS postgis;

CREATE TABLE IF NOT EXISTS users (
  id BIGSERIAL PRIMARY KEY,
  phone VARCHAR(20) UNIQUE NOT NULL,
  full_name VARCHAR(120) NOT NULL,
  home_district VARCHAR(80),
  guardian_phone VARCHAR(20),
  gender VARCHAR(20) DEFAULT 'unspecified',
  gov_id_type VARCHAR(40),
  gov_id_number VARCHAR(64),
  vehicle_rc_number VARCHAR(40),
  kyc_verified BOOLEAN DEFAULT FALSE,
  selfie_matched BOOLEAN DEFAULT FALSE,
  co2_saved_kg DOUBLE PRECISION DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS rides (
  id VARCHAR(40) PRIMARY KEY,
  driver_phone VARCHAR(20) REFERENCES users(phone),
  vehicle_type VARCHAR(10) CHECK (vehicle_type IN ('car', 'bike')),
  vehicle_model VARCHAR(80) NOT NULL,
  plate_number VARCHAR(24) NOT NULL,
  origin_name VARCHAR(160) NOT NULL,
  dest_name VARCHAR(160) NOT NULL,
  ride_scope VARCHAR(16) CHECK (ride_scope IN ('intracity', 'intercity')),
  route_line GEOGRAPHY(LineString, 4326) NOT NULL,
  distance_km DOUBLE PRECISION NOT NULL,
  seats_available INT NOT NULL,
  is_free BOOLEAN DEFAULT FALSE,
  price_inr NUMERIC(8,2) NOT NULL,
  commercial_fare_inr NUMERIC(8,2) NOT NULL,
  women_only BOOLEAN DEFAULT FALSE,
  boarding_pin CHAR(4) NOT NULL,
  departure_at TIMESTAMPTZ DEFAULT NOW(),
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_rides_route_gist ON rides USING GIST (route_line);

CREATE TABLE IF NOT EXISTS bookings (
  id BIGSERIAL PRIMARY KEY,
  ride_id VARCHAR(40) REFERENCES rides(id),
  passenger_phone VARCHAR(20) REFERENCES users(phone),
  pickup_point GEOGRAPHY(Point, 4326),
  dropoff_point GEOGRAPHY(Point, 4326),
  overlap_pct INT,
  status VARCHAR(24) DEFAULT 'confirmed',
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS telemetry_logs (
  id BIGSERIAL PRIMARY KEY,
  ride_id VARCHAR(40) REFERENCES rides(id),
  coords GEOGRAPHY(Point, 4326),
  speed_kmh DOUBLE PRECISION,
  deviation_m DOUBLE PRECISION,
  stop_duration_s DOUBLE PRECISION,
  anomaly_class INT DEFAULT 0, -- 0: Normal, 1: Deviation, 2: Night Stop
  recorded_at TIMESTAMPTZ DEFAULT NOW()
);

-- Corridor Matching Query: Matches any passenger pickup & dropoff within corridor_meters
-- along a driver's route polyline in forward travel direction:
-- SELECT id, origin_name, dest_name,
--   ROUND((ST_LineLocatePoint(route_line::geometry, $dropoff) - ST_LineLocatePoint(route_line::geometry, $pickup)) * 100) AS overlap_pct
-- FROM rides
-- WHERE ST_DWithin(route_line, $pickup::geography, $corridor_m)
--   AND ST_DWithin(route_line, $dropoff::geography, $corridor_m)
--   AND ST_LineLocatePoint(route_line::geometry, $pickup) < ST_LineLocatePoint(route_line::geometry, $dropoff);
