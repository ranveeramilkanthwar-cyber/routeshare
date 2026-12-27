import test from "node:test";
import assert from "node:assert/strict";
import { matchPassengerToPolyline, calculateMaxFuelCapInr } from "../src/db.js";
import { sendOtp, verifyOtp } from "../src/otp.js";

test("matchPassengerToPolyline matches passenger along middle corridor", () => {
  const polyline = [
    { lat: 12.9784, lng: 77.6408 },
    { lat: 12.9352, lng: 77.6245 },
    { lat: 12.8452, lng: 77.6602 },
  ];
  const res = matchPassengerToPolyline(
    polyline,
    { lat: 12.956, lng: 77.632 },
    { lat: 12.885, lng: 77.644 },
    2000
  );
  assert.equal(res.matched, true);
  assert.ok(res.overlapPct > 0);
});

test("calculateMaxFuelCapInr enforces <= 50% commercial fare", () => {
  const cap = calculateMaxFuelCapInr({ distanceKm: 20, vehicleType: "car", seats: 2 });
  assert.ok(cap.maxAllowedShareInr <= cap.commercialFareInr * 0.5);
});

test("OTP send and verify issues session token", () => {
  const { phone, devOtpPreview } = sendOtp("+919876543210");
  const { token, user } = verifyOtp(phone, devOtpPreview, { name: "Test Rider" });
  assert.ok(token.length > 16);
  assert.equal(user.name, "Test Rider");
});
