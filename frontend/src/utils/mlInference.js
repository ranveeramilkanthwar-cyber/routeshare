import modelData from "../ml/weights.json";

function linear(x, weight, bias) {
  return weight.map((row, i) => {
    let sum = bias[i];
    for (let j = 0; j < x.length; j++) sum += row[j] * x[j];
    return sum;
  });
}

function relu(arr) {
  return arr.map((v) => (v > 0 ? v : 0));
}

function layerNorm(arr, gamma, beta, eps = 1e-5) {
  const mean = arr.reduce((a, b) => a + b, 0) / arr.length;
  const variance = arr.reduce((a, b) => a + (b - mean) ** 2, 0) / arr.length;
  const invStd = 1 / Math.sqrt(variance + eps);
  return arr.map((v, i) => (v - mean) * invStd * gamma[i] + beta[i]);
}

function standardize(x, mean, scale) {
  return x.map((v, i) => (v - mean[i]) / (scale[i] || 1));
}

/**
 * Runs exact forward-pass inference using RTX 5050 GPU-trained RouteAnomalyNet
 * Classes: 0 = Normal, 1 = Route Deviation, 2 = Prolonged Night Stop
 */
export function evaluateTelemetryAnomaly({
  deviationMeters,
  speedKmh,
  stopDurationSec,
  hourOfDay = new Date().getHours(),
  progressRatio = 0.5,
  headingDiffDeg = 5,
}) {
  const isNight = hourOfDay >= 21 || hourOfDay <= 5 ? 1 : 0;
  const raw = [
    deviationMeters,
    speedKmh,
    stopDurationSec,
    hourOfDay,
    progressRatio,
    headingDiffDeg,
    isNight,
  ];
  const { mean, scale, weights } = modelData.anomaly;
  let h = standardize(raw, mean, scale);
  h = linear(h, weights["net.0.weight"], weights["net.0.bias"]);
  h = layerNorm(h, weights["net.1.weight"], weights["net.1.bias"]);
  h = relu(h);
  h = linear(h, weights["net.3.weight"], weights["net.3.bias"]);
  h = relu(h);
  h = linear(h, weights["net.5.weight"], weights["net.5.bias"]);
  h = relu(h);
  const logits = linear(h, weights["net.7.weight"], weights["net.7.bias"]);

  let predClass = 0;
  for (let i = 1; i < logits.length; i++) {
    if (logits[i] > logits[predClass]) predClass = i;
  }

  if (predClass === 1) {
    return {
      status: "ROUTE_DEVIATION",
      severity: "high",
      label: `Route Deviation (+${Math.round(deviationMeters)}m) • GPU Net`,
      action: isNight
        ? "Night-Safety Alert: Silent check-in & Guardian notified"
        : "Route deviation detected — verify with driver",
    };
  }
  if (predClass === 2) {
    return {
      status: "PROLONGED_NIGHT_STOP",
      severity: "critical",
      label: `Prolonged Night Stop (${Math.round(stopDurationSec / 60)}m) • GPU Net`,
      action: "Automated safety check-in triggered; SOS ready",
    };
  }
  return {
    status: "NORMAL",
    severity: "safe",
    label: isNight ? "On Route • Night Guardian Active" : "On Route • Normal",
    action: `GPU-trained RouteAnomalyNet (${modelData.gpu})`,
  };
}

/**
 * Runs exact forward-pass inference using RTX 5050 GPU-trained FuelCapRegressor
 */
export function predictFuelCapGpu({
  distanceKm,
  vehicleType,
  hourOfDay = new Date().getHours(),
  trafficFactor = 1.2,
  seatsShared = 1,
}) {
  const isIntercity = distanceKm > 35 ? 1 : 0;
  const vehNum = vehicleType === "bike" ? 0 : 1;
  const raw = [distanceKm, vehNum, hourOfDay, trafficFactor, seatsShared, isIntercity];
  const { mean, scale, weights } = modelData.fuel_cap;
  let h = standardize(raw, mean, scale);
  h = relu(linear(h, weights["net.0.weight"], weights["net.0.bias"]));
  h = relu(linear(h, weights["net.2.weight"], weights["net.2.bias"]));
  h = relu(linear(h, weights["net.4.weight"], weights["net.4.bias"]));
  const out = linear(h, weights["net.6.weight"], weights["net.6.bias"])[0];
  return Math.max(10, Math.round(out));
}

import { MAHARASHTRA_PLACES } from "../data/maharashtraGeo";

export function resolvePlaceFromText(text) {
  const clean = String(text || "").trim().toLowerCase();
  if (!clean) return null;
  return (
    MAHARASHTRA_PLACES.find((p) => p.name.toLowerCase() === clean) ||
    MAHARASHTRA_PLACES.find((p) => p.name.toLowerCase().includes(clean)) ||
    MAHARASHTRA_PLACES.find((p) => p.district.toLowerCase().includes(clean)) ||
    null
  );
}

export function parseNaturalLanguageRideLocal(query) {
  const raw = String(query || "").trim();
  const lower = raw.toLowerCase();

  let originText = "";
  let destText = "";
  const fromTo = /(?:from\s+)?([a-z\s]+?)\s+(?:to|->|→)\s+([a-z\s]+?)(?:\s+in|\s+at|\s+with|,|$)/i.exec(raw);
  const leavingFor = /leaving\s+([a-z\s]+?)\s+for\s+([a-z\s]+?)(?:\s+in|\s+at|\s+with|,|$)/i.exec(raw);
  const onlyTo = /(?:to|for)\s+([a-z\s]+?)(?:\s+in|\s+at|\s+with|,|$)/i.exec(raw);

  if (leavingFor) {
    originText = leavingFor[1].trim();
    destText = leavingFor[2].trim();
  } else if (fromTo) {
    originText = fromTo[1].trim();
    destText = fromTo[2].trim();
  } else if (onlyTo) {
    destText = onlyTo[1].trim();
  } else {
    destText = raw;
  }

  return {
    intent:
      lower.includes("leaving") || lower.includes("spare") || lower.includes("offer")
        ? "offer"
        : "search",
    vehicleType:
      lower.includes("bike") || lower.includes("two-wheeler")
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
    originPlace: resolvePlaceFromText(originText),
    destPlace: resolvePlaceFromText(destText),
  };
}
