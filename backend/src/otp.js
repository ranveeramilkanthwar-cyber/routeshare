/**
 * OTP Authentication & Session Manager
 */
import crypto from "node:crypto";

const otpStore = new Map(); // phone -> { code, expiresAt }
const sessionStore = new Map(); // token -> { phone, name, kycVerified, selfieMatched, gender }

export function sendOtp(phone) {
  const normalized = String(phone).replace(/\s+/g, "");
  if (!/^\+?[0-9]{10,14}$/.test(normalized)) {
    throw new Error("Invalid phone number format");
  }
  const code = String(crypto.randomInt(100000, 999999));
  otpStore.set(normalized, {
    code,
    expiresAt: Date.now() + 5 * 60 * 1000,
  });
  return { phone: normalized, expiresInSeconds: 300, devOtpPreview: code };
}

export function verifyOtp(phone, code, profile = {}) {
  const normalized = String(phone).replace(/\s+/g, "");
  const entry = otpStore.get(normalized);
  if (!entry) {
    throw new Error("OTP not requested or expired");
  }
  if (Date.now() > entry.expiresAt) {
    otpStore.delete(normalized);
    throw new Error("OTP expired");
  }
  if (entry.code !== String(code).trim()) {
    throw new Error("Invalid OTP code");
  }
  otpStore.delete(normalized);

  const token = crypto.randomBytes(24).toString("hex");
  const user = {
    phone: normalized,
    name: profile.name || "RouteShare Commuter",
    gender: profile.gender || "unspecified",
    kycVerified: false,
    selfieMatched: false,
    docs: {},
  };
  sessionStore.set(token, user);
  return { token, user };
}

export function getSession(token) {
  return sessionStore.get(token) || null;
}

export function updateSessionKyc(token, updates) {
  const user = sessionStore.get(token);
  if (!user) return null;
  Object.assign(user, updates);
  sessionStore.set(token, user);
  return user;
}
