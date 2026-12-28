/**
 * RouteShare Persistent Client Database (IndexedDB + localStorage fallback)
 * Stores:
 *  - users: registered accounts, OTP-verified profiles, KYC & Guardian SOS
 *  - rides: published & seeded intracity/intercity routes
 *  - bookings: user's booked rides & boarding PINs
 *  - meta: active session phone, saved location preferences
 */

const DB_NAME = "routeshare_db_v1";
const DB_VERSION = 1;

function openDb() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("IndexedDB unavailable"));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = (e) => {
      const db = e.target.result;
      if (!db.objectStoreNames.contains("users")) db.createObjectStore("users", { keyPath: "phone" });
      if (!db.objectStoreNames.contains("rides")) db.createObjectStore("rides", { keyPath: "id" });
      if (!db.objectStoreNames.contains("bookings")) db.createObjectStore("bookings", { keyPath: "bookingId" });
      if (!db.objectStoreNames.contains("meta")) db.createObjectStore("meta", { keyPath: "key" });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function idbPut(storeName, value) {
  try {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, "readwrite");
      tx.objectStore(storeName).put(value);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    return false;
  }
}

async function idbGet(storeName, key) {
  try {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, "readonly");
      const req = tx.objectStore(storeName).get(key);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

async function idbGetAll(storeName) {
  try {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, "readonly");
      const req = tx.objectStore(storeName).getAll();
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return [];
  }
}

export const db = {
  async saveUser(user) {
    await idbPut("users", user);
    await idbPut("meta", { key: "active_session", value: user });
    const accounts = JSON.parse(localStorage.getItem("routeshare_accounts") || "{}");
    accounts[user.phone] = user;
    localStorage.setItem("routeshare_accounts", JSON.stringify(accounts));
    localStorage.setItem("routeshare_user", JSON.stringify(user));
    return user;
  },

  async findUserByPhone(phone) {
    const fromIdb = await idbGet("users", phone);
    if (fromIdb) return fromIdb;
    const accounts = JSON.parse(localStorage.getItem("routeshare_accounts") || "{}");
    return accounts[phone] || null;
  },

  async getActiveSession() {
    const meta = await idbGet("meta", "active_session");
    if (meta?.value) return meta.value;
    try {
      return JSON.parse(localStorage.getItem("routeshare_user") || "null");
    } catch {
      return null;
    }
  },

  async clearSession() {
    await idbPut("meta", { key: "active_session", value: null });
    localStorage.removeItem("routeshare_user");
  },

  async saveRide(ride) {
    await idbPut("rides", ride);
    const saved = JSON.parse(localStorage.getItem("routeshare_custom_rides") || "[]");
    const next = [ride, ...saved.filter((r) => r.id !== ride.id)];
    localStorage.setItem("routeshare_custom_rides", JSON.stringify(next));
    return ride;
  },

  async getCustomRides() {
    const fromIdb = await idbGetAll("rides");
    if (fromIdb.length > 0) return fromIdb;
    try {
      return JSON.parse(localStorage.getItem("routeshare_custom_rides") || "[]");
    } catch {
      return [];
    }
  },

  async saveBooking(ride, userPhone) {
    const record = {
      bookingId: `bk-${Date.now()}`,
      userPhone: userPhone || "guest",
      bookedAt: new Date().toISOString(),
      ...ride,
    };
    await idbPut("bookings", record);
    const existing = JSON.parse(localStorage.getItem("routeshare_bookings") || "[]");
    localStorage.setItem("routeshare_bookings", JSON.stringify([record, ...existing]));
    return record;
  },

  async getBookings(userPhone) {
    const all = await idbGetAll("bookings");
    const list = all.length > 0 ? all : JSON.parse(localStorage.getItem("routeshare_bookings") || "[]");
    return userPhone ? list.filter((b) => b.userPhone === userPhone) : list;
  },

  async savePreferences(prefs) {
    await idbPut("meta", { key: "saved_prefs", value: prefs });
    localStorage.setItem("routeshare_prefs", JSON.stringify(prefs));
  },

  async getPreferences(fallback) {
    const meta = await idbGet("meta", "saved_prefs");
    if (meta?.value) return meta.value;
    try {
      return JSON.parse(localStorage.getItem("routeshare_prefs") || "null") || fallback;
    } catch {
      return fallback;
    }
  },
};
