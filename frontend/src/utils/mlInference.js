/**
 * Client-side Route Anomaly & Natural-Language Ride Parser
 * Mirrors our GPU-trained RouteAnomalyNet telemetry thresholds & Gemini NL parser.
 */

export function evaluateTelemetryAnomaly({
  deviationMeters,
  speedKmh,
  stopDurationSec,
  hourOfDay = new Date().getHours(),
}) {
  const isNight = hourOfDay >= 21 || hourOfDay <= 5;
  if (deviationMeters > 300) {
    return {
      status: "ROUTE_DEVIATION",
      severity: "high",
      label: `Route Deviation (+${Math.round(deviationMeters)}m)`,
      action: isNight
        ? "Night-Safety Alert: Silent check-in & Guardian notified"
        : "Route deviation detected — verify with driver",
    };
  }
  if (isNight && stopDurationSec >= 180 && speedKmh < 5) {
    return {
      status: "PROLONGED_NIGHT_STOP",
      severity: "critical",
      label: `Prolonged Night Stop (${Math.round(stopDurationSec / 60)}m)`,
      action: "Automated safety check-in triggered; SOS ready",
    };
  }
  return {
    status: "NORMAL",
    severity: "safe",
    label: isNight ? "On Route • Night Guardian Active" : "On Route • Normal",
    action: "Live GPS telemetry nominal",
  };
}

export function parseNaturalLanguageRideLocal(query) {
  const lower = String(query || "").toLowerCase();
  return {
    intent:
      lower.includes("leaving") || lower.includes("spare") || lower.includes("offer")
        ? "offer"
        : "search",
    vehicleType: lower.includes("bike") || lower.includes("two-wheeler")
      ? "bike"
      : lower.includes("car")
      ? "car"
      : "all",
    womenOnly: lower.includes("women") || lower.includes("female"),
    freeOnly: lower.includes("free"),
    seats: /(\d+)\s*(spare|seat)/.exec(lower)?.[1]
      ? Number(/(\d+)\s*(spare|seat)/.exec(lower)[1])
      : 1,
    departureMins: /(\d+)\s*min/.exec(lower)?.[1]
      ? Number(/(\d+)\s*min/.exec(lower)[1])
      : 15,
  };
}
