import { z } from "zod";

export const latLngSchema = z.object({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
});

export const registerSchema = z.object({
  fullName: z.string().min(2).max(100),
  email: z.string().email(),
  phone: z.string().regex(/^\+?[0-9]{10,14}$/, "Valid 10-14 digit phone required"),
  password: z.string().min(6).max(100),
  gender: z.enum(["male", "female", "other", "unspecified"]).default("unspecified"),
  role: z.enum(["rider", "driver", "both"]).default("both"),
});

export const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

export const contactSchema = z.object({
  name: z.string().min(2).max(80),
  phone: z.string().regex(/^\+?[0-9]{10,14}$/),
  relationship: z.string().min(2).max(40),
  notifyOnNightRide: z.boolean().default(true),
});

export const geoRouteRequestSchema = z.object({
  origin: latLngSchema,
  destination: latLngSchema,
  vehicleType: z.enum(["car", "bike"]).default("car"),
  seats: z.number().int().min(1).max(6).default(1),
  profile: z.enum(["driving", "foot"]).default("driving"),
});

export const publishRideSchema = z.object({
  tripType: z.enum(["intracity", "intercity"]).optional(),
  vehicleType: z.enum(["car", "bike"]),
  vehicleModel: z.string().min(2).max(80).optional(),
  originName: z.string().min(2).max(160),
  destName: z.string().min(2).max(160),
  origin: latLngSchema,
  dest: latLngSchema,
  departureTime: z.string().min(4),
  totalSeats: z.number().int().min(1).max(6),
  isFree: z.boolean().default(false),
  pricePerSeatInr: z.number().min(0).max(10000),
  womenOnly: z.boolean().default(false),
  notes: z.string().max(400).optional(),
});

export const createBookingSchema = z.object({
  rideId: z.string().min(2),
  pickupName: z.string().min(2).max(160),
  dropoffName: z.string().min(2).max(160),
  pickup: latLngSchema,
  dropoff: latLngSchema,
  seatsBooked: z.number().int().min(1).max(4).default(1),
});

export const verifyPinSchema = z.object({
  pin: z.string().regex(/^[0-9]{4}$/, "4-digit PIN required"),
});

export const kycVerifySchema = z.object({
  docType: z.enum(["Driving License", "Aadhaar", "Vehicle RC"]),
  docNumber: z.string().min(4).max(40),
  vehicleType: z.enum(["car", "bike", "none"]).default("car"),
  vehicleNumber: z.string().max(24).optional(),
  vehicleModel: z.string().max(60).optional(),
  selfieBase64: z.string().optional(),
});

export const telemetrySchema = z.object({
  rideId: z.string().min(2),
  bookingId: z.string().optional(),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  speedKmh: z.number().min(0).max(220).default(35),
  stopDurationSec: z.number().min(0).max(86400).default(0),
});

export const sosSchema = z.object({
  rideId: z.string().min(2),
  bookingId: z.string().optional(),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  reason: z.string().max(250).default("Emergency SOS triggered"),
});

export const reviewSchema = z.object({
  rideId: z.string().min(2),
  revieweeId: z.string().min(2),
  rating: z.number().int().min(1).max(5),
  tags: z.array(z.string()).max(6).default([]),
  comment: z.string().max(400).default(""),
});
