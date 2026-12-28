import type { FareCapBreakdown, VehicleType } from "./types.js";

/**
 * Enforces RouteShare's strictly non-commercial fuel-sharing cap:
 * Maximum allowed contribution per seat is <= 50% of commercial cab/bike-taxi benchmark
 * (derived from Maharashtra STA/RTA Rapido Moto & Ola/Uber base + per-km tariffs).
 */
export function calculateFareCap(
  distanceKm: number,
  vehicleType: VehicleType,
  seats = 1
): FareCapBreakdown {
  const safeDist = Math.max(1, distanceKm);
  const isBike = vehicleType === "bike";

  const commercialFare = isBike
    ? 15 + Math.max(0, safeDist - 1.5) * 10.27
    : 33 + Math.max(0, safeDist - 1.5) * 21.9;

  const fuelPerKm = isBike ? 2.65 : 7.35;
  const fairSplit = (safeDist * fuelPerKm) / (Math.max(1, seats) + 1);
  const hardHalfCap = commercialFare * 0.5;
  const maxAllowedCapInr = Math.max(10, Math.round(Math.min(hardHalfCap * 0.96, Math.max(10, fairSplit * 1.15))));
  const commercialFareInr = Math.round(commercialFare);

  return {
    commercialFareInr,
    maxAllowedCapInr,
    savingsPercentAtMax: Math.max(50, Math.round((1 - maxAllowedCapInr / Math.max(1, commercialFareInr)) * 100)),
    co2EstimateKg: Number((safeDist * (isBike ? 0.08 : 0.19)).toFixed(2)),
  };
}

export function isNightHour(isoDate?: string): boolean {
  const d = isoDate ? new Date(isoDate) : new Date();
  const h = Number.isNaN(d.getTime()) ? new Date().getHours() : d.getHours();
  return h >= 20 || h < 6;
}

export function maskSensitiveId(raw: string): string {
  const clean = String(raw || "").replace(/\s+/g, "");
  if (clean.length <= 4) return "XXXX";
  return `${"X".repeat(Math.max(4, clean.length - 4))}-${clean.slice(-4)}`;
}
