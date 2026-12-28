import { Router } from "express";
import { geoRouteRequestSchema } from "@routeshare/shared";
import { fetchStrictStreetRoute, searchNominatimPlaces } from "../services/osrm.js";

export const geoRouter = Router();

geoRouter.get("/search", async (req, res) => {
  const q = String(req.query.q || "").trim();
  if (q.length < 2) {
    res.json({ places: [] });
    return;
  }
  try {
    const places = await searchNominatimPlaces(q);
    res.json({ places });
  } catch (err) {
    res.status(503).json({
      error: "Place search temporarily unavailable",
      details: err instanceof Error ? err.message : "Search failed",
    });
  }
});

geoRouter.post("/route", async (req, res) => {
  const parsed = geoRouteRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || "Invalid coordinates" });
    return;
  }
  try {
    const route = await fetchStrictStreetRoute(parsed.data);
    res.json(route);
  } catch (err) {
    res.status(503).json({
      code: "ROAD_ROUTING_UNAVAILABLE",
      error: "Road routing temporarily unavailable — retrying",
      details: err instanceof Error ? err.message : "OSRM failure",
    });
  }
});
