import "dotenv/config";
import http from "node:http";
import express from "express";
import cors from "cors";
import helmet from "helmet";
import rateLimit from "express-rate-limit";
import { Server } from "socket.io";
import { minDistanceToRoadLine } from "@routeshare/shared";
import { authRouter, contactsRouter } from "./routes/auth.js";
import { geoRouter } from "./routes/geo.js";
import { ridesRouter } from "./routes/rides.js";
import { createBookingsRouter } from "./routes/bookings.js";
import { createSafetyRouter, guardianRouter } from "./routes/safety.js";
import { aiRouter, kycRouter, reviewsRouter } from "./routes/ai.js";
import { dbStore } from "./db/store.js";

const app = express();
app.use(helmet());
app.use(cors({ origin: process.env.CORS_ORIGIN || "*", credentials: true }));
app.use(express.json({ limit: "6mb" }));
app.use(rateLimit({ windowMs: 60_000, max: 180 }));

const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: process.env.CORS_ORIGIN || "*", methods: ["GET", "POST", "PATCH", "PUT", "DELETE"] },
});

app.get("/api/health", (_req, res) => {
  res.json({
    status: "ok",
    service: "routeshare-api",
    mockDb: dbStore.isMockMode(),
    timestamp: new Date().toISOString(),
  });
});

app.use("/api/auth", authRouter);
app.use("/api/contacts", contactsRouter);
app.use("/api/geo", geoRouter);
app.use("/api/rides", ridesRouter);
app.use("/api/bookings", createBookingsRouter(io));
app.use("/api/safety", createSafetyRouter(io));
app.use("/api/guardian", guardianRouter);
app.use("/api/ai", aiRouter);
app.use("/api/kyc", kycRouter);
app.use("/api/reviews", reviewsRouter);

io.on("connection", (socket) => {
  socket.on("ride:join", ({ rideId, guardianToken }: { rideId?: string; guardianToken?: string }) => {
    if (rideId) socket.join(`ride:${rideId}`);
    if (guardianToken) socket.join(`guardian:${guardianToken}`);
  });

  socket.on("ride:leave", ({ rideId }: { rideId?: string }) => {
    if (rideId) socket.leave(`ride:${rideId}`);
  });

  socket.on(
    "location:update",
    async (payload: {
      rideId: string;
      bookingId?: string;
      lat: number;
      lng: number;
      speedKmh?: number;
      stopDurationSec?: number;
    }) => {
      if (!payload?.rideId) return;
      const ride = await dbStore.getRideById(payload.rideId);
      const deviationMeters = ride
        ? minDistanceToRoadLine(ride.routePolyline, { lat: payload.lat, lng: payload.lng })
        : 0;
      const isDeviation = deviationMeters > 400;
      const isStop = (payload.stopDurationSec || 0) >= 300 && (payload.speedKmh ?? 30) < 5;
      const anomalyStatus = isDeviation ? "route_deviation" : isStop ? "prolonged_stop" : "normal";

      io.to(`ride:${payload.rideId}`).emit("location:update", {
        ...payload,
        deviationMeters,
        anomalyStatus,
        timestamp: new Date().toISOString(),
      });

      if (isDeviation || isStop) {
        const alertEv = await dbStore.createSafetyEvent({
          rideId: payload.rideId,
          bookingId: payload.bookingId,
          eventType: isDeviation ? "route_deviation" : "prolonged_stop",
          severity: isDeviation && ride?.isNightRide ? "critical" : "warning",
          lat: payload.lat,
          lng: payload.lng,
          details: { deviationMeters, stopDurationSec: payload.stopDurationSec || 0 },
          resolved: false,
        });
        io.to(`ride:${payload.rideId}`).emit("safety:alert", {
          ...alertEv,
          message: isDeviation
            ? `Route deviation (+${deviationMeters}m from road polyline)`
            : "Prolonged stop detected — silent safety check-in triggered",
        });
      }
    }
  );

  socket.on(
    "chat:message",
    async (payload: { rideId: string; senderId: string; senderName: string; body: string }) => {
      if (!payload?.rideId || !payload?.body?.trim()) return;
      const saved = await dbStore.addRideMessage(
        payload.rideId,
        payload.senderId || "guest",
        payload.senderName || "Commuter",
        payload.body.trim()
      );
      io.to(`ride:${payload.rideId}`).emit("chat:message", saved);
    }
  );

  socket.on(
    "safety:checkin_response",
    async (payload: { rideId: string; bookingId?: string; safe: boolean; lat?: number; lng?: number }) => {
      if (!payload?.rideId) return;
      const ev = await dbStore.createSafetyEvent({
        rideId: payload.rideId,
        bookingId: payload.bookingId,
        eventType: payload.safe ? "checkin_ok" : "sos",
        severity: payload.safe ? "info" : "critical",
        lat: payload.lat || 0,
        lng: payload.lng || 0,
        details: { safe: payload.safe },
        resolved: payload.safe,
      });
      io.to(`ride:${payload.rideId}`).emit("safety:alert", {
        ...ev,
        message: payload.safe ? "Passenger confirmed safety ✓" : "Check-in failed — SOS escalated!",
      });
    }
  );
});

const PORT = Number(process.env.PORT || 4001);
server.listen(PORT, () => {
  console.log(`RouteShare API + Socket.io listening on http://localhost:${PORT} (mockDb=${dbStore.isMockMode()})`);
});
