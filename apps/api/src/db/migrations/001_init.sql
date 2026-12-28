CREATE EXTENSION IF NOT EXISTS postgis;
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  full_name VARCHAR(120) NOT NULL,
  email VARCHAR(160) UNIQUE NOT NULL,
  phone VARCHAR(24) NOT NULL,
  password_hash TEXT NOT NULL,
  gender VARCHAR(24) DEFAULT 'unspecified',
  role VARCHAR(20) DEFAULT 'both',
  avatar_url TEXT,
  trust_score NUMERIC(3,2) DEFAULT 4.90,
  total_rides INT DEFAULT 0,
  co2_saved_kg DOUBLE PRECISION DEFAULT 0,
  fuel_money_saved_inr DOUBLE PRECISION DEFAULT 0,
  kyc_status VARCHAR(20) DEFAULT 'pending',
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS kyc_verifications (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  doc_type VARCHAR(40) NOT NULL,
  masked_doc_ref VARCHAR(64) NOT NULL,
  vehicle_type VARCHAR(20) DEFAULT 'car',
  vehicle_number VARCHAR(32),
  vehicle_model VARCHAR(80),
  selfie_match_score NUMERIC(4,3) DEFAULT 0.960,
  gemini_verification_json JSONB DEFAULT '{}'::jsonb,
  status VARCHAR(20) DEFAULT 'verified',
  verified_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS emergency_contacts (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name VARCHAR(100) NOT NULL,
  phone VARCHAR(24) NOT NULL,
  relationship VARCHAR(48) NOT NULL,
  notify_on_night_ride BOOLEAN DEFAULT TRUE
);

CREATE TABLE IF NOT EXISTS rides (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  driver_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  trip_type VARCHAR(16) NOT NULL DEFAULT 'intracity' CHECK (trip_type IN ('intracity', 'intercity')),
  vehicle_type VARCHAR(12) NOT NULL CHECK (vehicle_type IN ('car', 'bike')),
  origin_name VARCHAR(180) NOT NULL,
  dest_name VARCHAR(180) NOT NULL,
  origin_geom GEOGRAPHY(Point, 4326) NOT NULL,
  dest_geom GEOGRAPHY(Point, 4326) NOT NULL,
  route_polyline GEOMETRY(LineString, 4326) NOT NULL,
  distance_km DOUBLE PRECISION NOT NULL,
  duration_min INT NOT NULL,
  departure_time TIMESTAMPTZ NOT NULL,
  total_seats INT NOT NULL,
  available_seats INT NOT NULL,
  is_free BOOLEAN DEFAULT FALSE,
  price_per_seat_inr NUMERIC(10,2) NOT NULL,
  max_allowed_cap_inr NUMERIC(10,2) NOT NULL,
  women_only BOOLEAN DEFAULT FALSE,
  is_night_ride BOOLEAN DEFAULT FALSE,
  notes TEXT,
  status VARCHAR(24) DEFAULT 'active',
  created_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE rides ADD COLUMN IF NOT EXISTS trip_type VARCHAR(16) NOT NULL DEFAULT 'intracity';
CREATE INDEX IF NOT EXISTS idx_rides_origin_gist ON rides USING GIST (origin_geom);
CREATE INDEX IF NOT EXISTS idx_rides_dest_gist ON rides USING GIST (dest_geom);
CREATE INDEX IF NOT EXISTS idx_rides_polyline_gist ON rides USING GIST (route_polyline);
CREATE INDEX IF NOT EXISTS idx_rides_trip_type ON rides (trip_type);
CREATE INDEX IF NOT EXISTS idx_rides_status ON rides (status);

CREATE TABLE IF NOT EXISTS ride_bookings (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  ride_id UUID NOT NULL REFERENCES rides(id) ON DELETE CASCADE,
  passenger_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  pickup_name VARCHAR(180) NOT NULL,
  dropoff_name VARCHAR(180) NOT NULL,
  pickup_geom GEOGRAPHY(Point, 4326) NOT NULL,
  dropoff_geom GEOGRAPHY(Point, 4326) NOT NULL,
  seats_booked INT DEFAULT 1,
  agreed_fare_inr NUMERIC(10,2) NOT NULL,
  boarding_pin CHAR(4) NOT NULL,
  pin_verified BOOLEAN DEFAULT FALSE,
  guardian_share_token VARCHAR(64) UNIQUE NOT NULL,
  status VARCHAR(24) DEFAULT 'confirmed',
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_bookings_pickup_gist ON ride_bookings USING GIST (pickup_geom);
CREATE INDEX IF NOT EXISTS idx_bookings_dropoff_gist ON ride_bookings USING GIST (dropoff_geom);

CREATE TABLE IF NOT EXISTS ride_messages (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  ride_id UUID NOT NULL REFERENCES rides(id) ON DELETE CASCADE,
  sender_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  body TEXT NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS safety_events (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  ride_id UUID NOT NULL REFERENCES rides(id) ON DELETE CASCADE,
  booking_id UUID REFERENCES ride_bookings(id) ON DELETE SET NULL,
  event_type VARCHAR(32) NOT NULL,
  severity VARCHAR(20) NOT NULL,
  lat DOUBLE PRECISION NOT NULL,
  lng DOUBLE PRECISION NOT NULL,
  details_json JSONB DEFAULT '{}'::jsonb,
  resolved BOOLEAN DEFAULT FALSE,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS trust_reviews (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  ride_id UUID NOT NULL REFERENCES rides(id) ON DELETE CASCADE,
  reviewer_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  reviewee_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  rating INT NOT NULL CHECK (rating BETWEEN 1 AND 5),
  tags JSONB DEFAULT '[]'::jsonb,
  comment TEXT DEFAULT '',
  ai_summary TEXT DEFAULT '',
  created_at TIMESTAMPTZ DEFAULT NOW()
);
