import "dotenv/config";
import http from "node:http";
import express from "express";
import cors from "cors";
import { Server } from "socket.io";
import {
  calculateMaxFuelCapInr,
  initialRides,
  matchPassengerToPolyline,
} from "./db.js";
import { getSession, sendOtp, updateSessionKyc, verifyOtp } from "./otp.js";
import { parseNaturalLanguageRide, verifyKycAndSelfie } from "./gemini.js";

const app = express();
app.use(cors());
app.use(express.json({ limit: "4mb" }));

const rides = [...initialRides];

app.get("/api/health", (_req, res) => {
  res.json({ status: "ok", service: "routeshare-api", ridesCount: rides.length });
});

// OTP Authentication
app.post("/api/auth/send-otp", (req, res) => {
  try {
    const result = sendOtp(req.body?.phone);
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.post("/api/auth/verify-otp", (req, res) => {
  try {
    const result = verifyOtp(req.body?.phone, req.body?.code, req.body?.profile);
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// Dual-sided KYC & Live Selfie Verification
app.post("/api/kyc/verify", async (req, res) => {
  const token = req.headers.authorization?.replace("Bearer ", "");
  const session = token ? getSession(token) : null;
  const result = await verifyKycAndSelfie(req.body || {});
  if (session && result.verified) {
    updateSessionKyc(token, {
      kycVerified: true,
      selfieMatched: true,
      name: req.body?.fullName || session.name,
    });
  }
  res.json({ ...result, user: session });
});

// Natural-language ride bar parser
app.post("/api/ai/parse-ride", async (req, res) => {
  const parsed = await parseNaturalLanguageRide(req.body?.query || "");
  res.json(parsed);
});

// Spatial Ride Matching (corridor polyline query)
app.get("/api/rides", (req, res) => {
  const { vehicleType, womenOnly, freeOnly, pickupLat, pickupLng, dropoffLat, dropoffLng } =
    req.query;

  const hasCoords = pickupLat && pickupLng && dropoffLat && dropoffLng;
  const pickup = hasCoords ? { lat: Number(pickupLat), lng: Number(pickupLng) } : null;
  const dropoff = hasCoords ? { lat: Number(dropoffLat), lng: Number(dropoffLng) } : null;

  const results = rides
    .filter((r) => (vehicleType && vehicleType !== "all" ? r.vehicleType === vehicleType : true))
    .filter((r) => (womenOnly === "true" ? r.womenOnly : true))
    .filter((r) => (freeOnly === "true" ? r.isFree : true))
    .map((r) => {
      if (!hasCoords) {
        return { ...r, matchInfo: { matched: true, overlapPct: 88, pickupDistM: 180, dropoffDistM: 220 } };
      }
      const matchInfo = matchPassengerToPolyline(r.polyline, pickup, dropoff, 4500);
      return { ...r, matchInfo };
    })
    .filter((r) => (!hasCoords ? true : r.matchInfo.matched));

  res.json({ rides: results });
});

// Publish a new route (enforces <=50% fuel-share cap)
app.post("/api/rides", (req, res) => {
  const body = req.body || {};
  const distanceKm = Math.max(1, Number(body.distanceKm || 12));
  const vehicleType = body.vehicleType === "bike" ? "bike" : "car";
  const seatsAvailable = Math.max(1, Number(body.seatsAvailable || 1));
  const cap = calculateMaxFuelCapInr({ distanceKm, vehicleType, seats: seatsAvailable });
  const isFree = Boolean(body.isFree);
  const requestedPrice = isFree ? 0 : Math.min(cap.maxAllowedShareInr, Math.max(0, Number(body.priceInr || cap.maxAllowedShareInr)));

  const newRide = {
    id: `rs-${Date.now().toString().slice(-5)}`,
    driverName: body.driverName || "Verified Owner",
    driverGender: body.driverGender || "unspecified",
    verifiedKyc: true,
    selfieMatched: true,
    rating: 4.9,
    vehicleType,
    vehicleModel: body.vehicleModel || (vehicleType === "bike" ? "2-Wheeler" : "4-Wheeler"),
    plateNumber: body.plateNumber || "KA-01-RS-2026",
    originName: body.originName || "Current Location",
    destName: body.destName || "Destination",
    departureTime: body.departureTime || "In 15 mins",
    seatsAvailable,
    totalSeats: seatsAvailable,
    isFree,
    priceInr: requestedPrice,
    commercialFareInr: cap.commercialFareInr,
    womenOnly: Boolean(body.womenOnly),
    distanceKm,
    boardingPin: String(Math.floor(1000 + Math.random() * 9000)),
    polyline: Array.isArray(body.polyline) && body.polyline.length >= 2
      ? body.polyline
      : [
          { lat: 12.9716, lng: 77.5946 },
          { lat: 12.9352, lng: 77.6245 },
        ],
  };

  rides.unshift(newRide);
  io.emit("ride:published", newRide);
  res.status(201).json({ ride: newRide, cap });
});

// Fuel cap calculator endpoint
app.get("/api/fuel-cap", (req, res) => {
  const distanceKm = Math.max(1, Number(req.query.distanceKm || 10));
  const vehicleType = req.query.vehicleType === "bike" ? "bike" : "car";
  const seats = Math.max(1, Number(req.query.seats || 1));
  res.json(calculateMaxFuelCapInr({ distanceKm, vehicleType, seats }));
});

const server = http.createServer(app);
const io = new Server(server, { cors: { origin: "*" } });

io.on("connection", (socket) => {
  socket.on("ride:join", (rideId) => {
    socket.join(`ride:${rideId}`);
  });

  socket.on("gps:update", (payload) => {
    io.to(`ride:${payload.rideId}`).emit("gps:stream", payload);
  });

  socket.on("chat:message", (payload) => {
    io.to(`ride:${payload.rideId}`).emit("chat:message", {
      ...payload,
      timestamp: new Date().toISOString(),
    });
  });

  socket.on("sos:trigger", (payload) => {
    io.to(`ride:${payload.rideId}`).emit("sos:alert", {
      ...payload,
      timestamp: new Date().toISOString(),
    });
  });
});

const PORT = Number(process.env.PORT || 4000);
if (process.env.NODE_ENV !== "test") {
  server.listen(PORT, () => {
    console.log(`RouteShare API & Socket.io listening on http://localhost:${PORT}`);
  });
}

export { app, server };
