export type VehicleType = "car" | "bike";
export type TripType = "intracity" | "intercity";
export type Gender = "male" | "female" | "other" | "unspecified";
export type KycStatus = "pending" | "verified" | "rejected";
export type RideStatus = "scheduled" | "active" | "completed" | "cancelled";
export type BookingStatus =
  | "requested"
  | "accepted"
  | "confirmed"
  | "boarded"
  | "in_progress"
  | "completed"
  | "cancelled";

export interface LatLng {
  lat: number;
  lng: number;
}

export interface GeoJsonLineString {
  type: "LineString";
  coordinates: [number, number][]; // [lng, lat]
}

export interface RouteStepSummary {
  instruction: string;
  streetName: string;
  distanceMeters: number;
  durationSeconds: number;
}

export interface StreetRouteResult {
  polyline: GeoJsonLineString;
  distanceKm: number;
  durationMin: number;
  steps: RouteStepSummary[];
  fareCap: FareCapBreakdown;
  source: "osrm" | "osrm-cache";
}

export interface FareCapBreakdown {
  commercialFareInr: number;
  maxAllowedCapInr: number;
  savingsPercentAtMax: number;
  co2EstimateKg: number;
}

export interface UserPublic {
  id: string;
  fullName: string;
  email: string;
  phone: string;
  gender: Gender;
  role: "rider" | "driver" | "both";
  avatarUrl?: string;
  trustScore: number;
  totalRides: number;
  co2SavedKg: number;
  fuelMoneySavedInr: number;
  kycStatus: KycStatus;
  createdAt: string;
}

export interface EmergencyContact {
  id: string;
  userId: string;
  name: string;
  phone: string;
  relationship: string;
  notifyOnNightRide: boolean;
}

export interface RideRecord {
  id: string;
  driverId: string;
  driver?: UserPublic;
  tripType: TripType;
  vehicleType: VehicleType;
  vehicleModel?: string;
  vehicleNumberMasked?: string;
  originName: string;
  destName: string;
  origin: LatLng;
  dest: LatLng;
  routePolyline: GeoJsonLineString;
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
  notes?: string;
  status: RideStatus;
  createdAt: string;
}

export interface MatchedRide extends RideRecord {
  matchPercent: number;
  detourKm: number;
  pickupWalkMeters: number;
  dropoffWalkMeters: number;
  pickupRoadKm: number;
  pickupRoadEstimated?: boolean;
  sharedRouteRoadKm: number;
  totalRouteRoadKm: number;
  pickupDistMetersToLine?: number;
  insideRadius?: boolean;
  snappedPickup: LatLng;
  snappedDropoff: LatLng;
  sharedSegmentPolyline: GeoJsonLineString;
  pickupAccessPolyline?: GeoJsonLineString;
  walkingAccessPolyline?: GeoJsonLineString;
}

export interface RideBooking {
  id: string;
  rideId: string;
  ride?: RideRecord;
  passengerId: string;
  passenger?: UserPublic;
  pickupName: string;
  dropoffName: string;
  pickup: LatLng;
  dropoff: LatLng;
  seatsBooked: number;
  agreedFareInr: number;
  boardingPin: string;
  pinVerified: boolean;
  guardianShareToken: string;
  status: BookingStatus;
  createdAt: string;
}

export interface SafetyEvent {
  id: string;
  rideId: string;
  bookingId?: string;
  eventType:
    | "route_deviation"
    | "prolonged_stop"
    | "silent_checkin"
    | "checkin_ok"
    | "sos"
    | "sos_alert";
  severity: "info" | "warning" | "critical";
  lat: number;
  lng: number;
  details: Record<string, unknown>;
  resolved: boolean;
  createdAt: string;
}

export interface TrustReview {
  id: string;
  rideId: string;
  reviewerId: string;
  revieweeId: string;
  rating: number;
  tags: string[];
  comment: string;
  aiSummary: string;
  createdAt: string;
}
