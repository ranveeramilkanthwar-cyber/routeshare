import { Router } from "express";
import type { Server } from "socket.io";
import { createBookingSchema, verifyPinSchema } from "@routeshare/shared";
import { dbStore } from "../db/store.js";
import { requireAuth, type AuthRequest } from "../middleware/auth.js";

export function createBookingsRouter(io: Server) {
  const router = Router();

  router.get("/", requireAuth, async (req: AuthRequest, res) => {
    const bookings = await dbStore.listBookingsForUser(req.userId!);
    res.json({ bookings });
  });

  router.get("/:id", requireAuth, async (req: AuthRequest, res) => {
    const booking = await dbStore.getBookingById(String(req.params.id));
    if (!booking) {
      res.status(404).json({ error: "Booking not found" });
      return;
    }
    const [messages, safetyEvents] = await Promise.all([
      dbStore.listRideMessages(booking.rideId),
      dbStore.listSafetyEvents(booking.rideId),
    ]);
    res.json({ booking, messages, safetyEvents });
  });

  router.post("/", requireAuth, async (req: AuthRequest, res) => {
    const parsed = createBookingSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || "Invalid booking payload" });
      return;
    }
    try {
      const booking = await dbStore.createBooking({
        ...parsed.data,
        passengerId: req.userId!,
      });
      io.to(`ride:${booking.rideId}`).emit("booking:updated", { booking });
      res.status(201).json({ booking });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : "Booking failed" });
    }
  });

  router.patch("/:id/status", requireAuth, async (req: AuthRequest, res) => {
    const status = req.body?.status;
    if (!["confirmed", "in_progress", "completed", "cancelled"].includes(status)) {
      res.status(400).json({ error: "Invalid status" });
      return;
    }
    const booking = await dbStore.updateBookingStatus(String(req.params.id), status);
    if (!booking) {
      res.status(404).json({ error: "Booking not found" });
      return;
    }
    io.to(`ride:${booking.rideId}`).emit("booking:updated", { booking });
    io.to(`guardian:${booking.guardianShareToken}`).emit("booking:updated", { booking });
    res.json({ booking });
  });

  router.post("/:id/verify-pin", requireAuth, async (req: AuthRequest, res) => {
    const parsed = verifyPinSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "4-digit PIN required" });
      return;
    }
    const result = await dbStore.verifyBookingPin(String(req.params.id), parsed.data.pin);
    if (!result.booking) {
      res.status(404).json({ error: "Booking not found" });
      return;
    }
    if (!result.verified) {
      res.status(400).json({ error: "Incorrect 4-digit boarding PIN", verified: false });
      return;
    }
    io.to(`ride:${result.booking.rideId}`).emit("booking:updated", { booking: result.booking });
    res.json(result);
  });

  return router;
}
