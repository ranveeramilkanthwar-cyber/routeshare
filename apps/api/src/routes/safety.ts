import { Router } from "express";
import type { Server } from "socket.io";
import { minDistanceToRoadLine, sosSchema, telemetrySchema } from "@routeshare/shared";
import { dbStore } from "../db/store.js";
import { requireAuth, type AuthRequest } from "../middleware/auth.js";

export function createSafetyRouter(io: Server) {
  const router = Router();

  // Evaluates live GPS against full OSRM road-wise polyline
  router.post("/telemetry", requireAuth, async (req: AuthRequest, res) => {
    const parsed = telemetrySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || "Invalid telemetry" });
      return;
    }
    const ride = await dbStore.getRideById(parsed.data.rideId);
    if (!ride) {
      res.status(404).json({ error: "Ride not found" });
      return;
    }

    const deviationMeters = minDistanceToRoadLine(ride.routePolyline, {
      lat: parsed.data.lat,
      lng: parsed.data.lng,
    });

    const isDeviation = deviationMeters > 400;
    const isProlongedStop = parsed.data.stopDurationSec >= 300 && parsed.data.speedKmh < 5;

    let alertEvent = null;
    if (isDeviation || isProlongedStop) {
      alertEvent = await dbStore.createSafetyEvent({
        rideId: ride.id,
        bookingId: parsed.data.bookingId,
        eventType: isDeviation ? "route_deviation" : "prolonged_stop",
        severity: isDeviation && ride.isNightRide ? "critical" : "warning",
        lat: parsed.data.lat,
        lng: parsed.data.lng,
        details: { deviationMeters, stopDurationSec: parsed.data.stopDurationSec, speedKmh: parsed.data.speedKmh },
        resolved: false,
      });

      io.to(`ride:${ride.id}`).emit("safety:alert", {
        ...alertEvent,
        message: isDeviation
          ? `Route deviation detected (+${deviationMeters}m from OSRM road corridor)`
          : `Prolonged stationary stop (${Math.round(parsed.data.stopDurationSec / 60)} min)`,
      });
    }

    io.to(`ride:${ride.id}`).emit("location:update", {
      rideId: ride.id,
      lat: parsed.data.lat,
      lng: parsed.data.lng,
      speedKmh: parsed.data.speedKmh,
      deviationMeters,
      anomalyStatus: isDeviation ? "route_deviation" : isProlongedStop ? "prolonged_stop" : "normal",
      timestamp: new Date().toISOString(),
    });

    res.json({
      deviationMeters,
      anomalyStatus: isDeviation ? "route_deviation" : isProlongedStop ? "prolonged_stop" : "normal",
      alertEvent,
    });
  });

  router.post("/sos", requireAuth, async (req: AuthRequest, res) => {
    const parsed = sosSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Invalid SOS payload" });
      return;
    }
    const ev = await dbStore.createSafetyEvent({
      rideId: parsed.data.rideId,
      bookingId: parsed.data.bookingId,
      eventType: "sos",
      severity: "critical",
      lat: parsed.data.lat,
      lng: parsed.data.lng,
      details: { reason: parsed.data.reason, triggeredBy: req.userId },
      resolved: false,
    });

    const booking = parsed.data.bookingId ? await dbStore.getBookingById(parsed.data.bookingId) : null;
    const guardianUrl = booking ? `/track/${booking.guardianShareToken}` : null;
    const payload = {
      event: ev,
      emergencyLinks: { police: "tel:112", womenHelpline: "tel:1091" },
      guardianUrl,
    };

    io.to(`ride:${parsed.data.rideId}`).emit("sos:triggered", payload);
    if (booking) {
      io.to(`guardian:${booking.guardianShareToken}`).emit("sos:triggered", payload);
    }
    res.status(201).json(payload);
  });

  return router;
}

export const guardianRouter = Router();

guardianRouter.get("/:token", async (req, res) => {
  const booking = await dbStore.getBookingByGuardianToken(String(req.params.token));
  if (!booking) {
    res.status(404).json({ error: "Tracking link expired or invalid" });
    return;
  }
  const safetyEvents = await dbStore.listSafetyEvents(booking.rideId);
  res.json({ booking, safetyEvents });
});
