import { Router, type Request, type Response } from "express";
import { classifyTripType, publishRideSchema } from "@routeshare/shared";
import { dbStore } from "../db/store.js";
import { requireAuth, type AuthRequest } from "../middleware/auth.js";
import { fetchStrictStreetRoute } from "../services/osrm.js";

export const ridesRouter = Router();

function parseNum(val: unknown): number | undefined {
  if (val === undefined || val === "") return undefined;
  const n = Number(val);
  return Number.isFinite(n) ? n : undefined;
}

function parseTripType(val: unknown): "all" | "intracity" | "intercity" {
  const s = String(val || "all").toLowerCase();
  if (s === "intracity" || s === "intercity") return s;
  return "all";
}

function parseSort(val: unknown): "nearest_road" | "earliest" | "lowest_fare" | "highest_trust" {
  const s = String(val || "nearest_road");
  if (s === "earliest" || s === "lowest_fare" || s === "highest_trust") return s;
  return "nearest_road";
}

async function handleNearbyOrMatch(req: Request, res: Response) {
  const {
    lat,
    lng,
    pickupLat,
    pickupLng,
    destLat,
    destLng,
    dropoffLat,
    dropoffLng,
    radiusKm,
    corridorMeters,
    tripType,
    vehicleType,
    freeOnly,
    womenOnly,
    verifiedOnly,
    nightSafe,
    destQuery,
    q,
    sort,
    page,
    limit,
  } = req.query;

  const pLat = parseNum(pickupLat ?? lat);
  const pLng = parseNum(pickupLng ?? lng);
  const dLat = parseNum(dropoffLat ?? destLat);
  const dLng = parseNum(dropoffLng ?? destLng);

  const pickup = pLat !== undefined && pLng !== undefined ? { lat: pLat, lng: pLng } : undefined;
  const dropoff = dLat !== undefined && dLng !== undefined ? { lat: dLat, lng: dLng } : undefined;

  const resolvedRadiusKm =
    parseNum(radiusKm) ?? (parseNum(corridorMeters) ? Number(corridorMeters) / 1000 : 3);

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

  const result = await dbStore.queryRidesNearbyOrCorridor({
    pickup,
    dropoff,
    radiusKm: resolvedRadiusKm,
    corridorMeters: parseNum(corridorMeters),
    tripType: parseTripType(tripType),
    vehicleType: vehicleType ? String(vehicleType) : "all",
    freeOnly: freeOnly === "true",
    womenOnly: womenOnly === "true",
    verifiedOnly: verifiedOnly === "true",
    nightSafe: nightSafe === "true",
    destQuery: (destQuery ?? q) ? String(destQuery ?? q) : undefined,
    sort: parseSort(sort),
    page: parseNum(page) ?? 1,
    limit: parseNum(limit) ?? 12,
  });

  // Attach real OSRM street access path to the top highlighted ride so map draws zero straight lines
  if (pickup && result.rides.length > 0 && result.rides[0].pickupRoadKm > 0.04) {
    try {
      const accessRoute = await fetchStrictStreetRoute({
        origin: pickup,
        destination: result.rides[0].snappedPickup,
        profile: "driving",
      });
      result.rides[0].pickupAccessPolyline = accessRoute.polyline;
      result.rides[0].walkingAccessPolyline = accessRoute.polyline;
      result.rides[0].pickupRoadKm = accessRoute.distanceKm;
      result.rides[0].pickupRoadEstimated = false;
    } catch {
      // Keep table distance / estimated flag
    }
  }

  res.json({
    ...result,
    radiusKm: resolvedRadiusKm,
    tripType: parseTripType(tripType),
    passengerRoute,
  });
}

// IMPORTANT: Register /nearby and /match BEFORE /:id
ridesRouter.get("/nearby", handleNearbyOrMatch);
ridesRouter.get("/match", handleNearbyOrMatch);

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

    const tripType = classifyTripType(roadRoute.distanceKm, parsed.data.tripType);
    const ride = await dbStore.createRide({
      driverId: req.userId!,
      tripType,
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
