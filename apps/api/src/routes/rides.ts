import { Router } from "express";
import { publishRideSchema } from "@routeshare/shared";
import { dbStore } from "../db/store.js";
import { requireAuth, type AuthRequest } from "../middleware/auth.js";
import { fetchStrictStreetRoute } from "../services/osrm.js";

export const ridesRouter = Router();

ridesRouter.get("/match", async (req, res) => {
  const {
    pickupLat,
    pickupLng,
    dropoffLat,
    dropoffLng,
    corridorMeters,
    vehicleType,
    freeOnly,
    womenOnly,
    verifiedOnly,
    nightSafe,
  } = req.query;

  const hasPickup = pickupLat !== undefined && pickupLng !== undefined;
  const hasDropoff = dropoffLat !== undefined && dropoffLng !== undefined;

  const pickup = hasPickup ? { lat: Number(pickupLat), lng: Number(pickupLng) } : undefined;
  const dropoff = hasDropoff ? { lat: Number(dropoffLat), lng: Number(dropoffLng) } : undefined;

  let passengerRoute = null;
  if (pickup && dropoff) {
    try {
      passengerRoute = await fetchStrictStreetRoute({
        origin: pickup,
        destination: dropoff,
        vehicleType: vehicleType === "bike" ? "bike" : "car",
      });
    } catch {
      passengerRoute = null;
    }
  }

  const rides = await dbStore.matchRides({
    pickup,
    dropoff,
    corridorMeters: corridorMeters ? Number(corridorMeters) : 3500,
    vehicleType: vehicleType ? String(vehicleType) : "all",
    freeOnly: freeOnly === "true",
    womenOnly: womenOnly === "true",
    verifiedOnly: verifiedOnly === "true",
    nightSafe: nightSafe === "true",
  });

  res.json({ rides, passengerRoute });
});

ridesRouter.get("/:id", async (req, res) => {
  const ride = await dbStore.getRideById(String(req.params.id));
  if (!ride) {
    res.status(404).json({ error: "Ride not found" });
    return;
  }
  const messages = await dbStore.listRideMessages(ride.id);
  const safetyEvents = await dbStore.listSafetyEvents(ride.id);
  res.json({ ride, messages, safetyEvents });
});

ridesRouter.post("/", requireAuth, async (req: AuthRequest, res) => {
  const parsed = publishRideSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || "Invalid ride payload" });
    return;
  }

  try {
    // Always compute full street-wise OSRM geometry server-side (never straight lines)
    const roadRoute = await fetchStrictStreetRoute({
      origin: parsed.data.origin,
      destination: parsed.data.dest,
      vehicleType: parsed.data.vehicleType,
      seats: parsed.data.totalSeats,
      profile: "driving",
    });

    if (
      !parsed.data.isFree &&
      parsed.data.pricePerSeatInr > roadRoute.fareCap.maxAllowedCapInr
    ) {
      res.status(400).json({
        error: `Fuel share ₹${parsed.data.pricePerSeatInr} exceeds non-commercial cap of ₹${roadRoute.fareCap.maxAllowedCapInr} (<= 50% commercial fare).`,
        maxAllowedCapInr: roadRoute.fareCap.maxAllowedCapInr,
      });
      return;
    }

    const ride = await dbStore.createRide({
      driverId: req.userId!,
      vehicleType: parsed.data.vehicleType,
      vehicleModel: parsed.data.vehicleModel,
      originName: parsed.data.originName,
      destName: parsed.data.destName,
      origin: parsed.data.origin,
      dest: parsed.data.dest,
      routePolyline: roadRoute.polyline,
      distanceKm: roadRoute.distanceKm,
      durationMin: roadRoute.durationMin,
      departureTime: parsed.data.departureTime,
      totalSeats: parsed.data.totalSeats,
      isFree: parsed.data.isFree,
      pricePerSeatInr: parsed.data.isFree ? 0 : parsed.data.pricePerSeatInr,
      womenOnly: parsed.data.womenOnly,
      notes: parsed.data.notes,
    });

    res.status(201).json({ ride, roadRoute });
  } catch (err) {
    res.status(503).json({
      code: "ROAD_ROUTING_UNAVAILABLE",
      error: "Road routing temporarily unavailable — could not verify street polyline",
      details: err instanceof Error ? err.message : "OSRM failure",
    });
  }
});
