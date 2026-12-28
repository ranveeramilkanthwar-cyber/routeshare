import type {
  EmergencyContact,
  MatchedRide,
  RideBooking,
  RideRecord,
  SafetyEvent,
  StreetRouteResult,
  TripType,
  TrustReview,
  UserPublic,
} from "@routeshare/shared";

export const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:4001";
export const SOCKET_URL = process.env.NEXT_PUBLIC_SOCKET_URL || "http://localhost:4001";

export interface RideDiscoveryResponse {
  rides: MatchedRide[];
  totalCount: number;
  page: number;
  limit: number;
  hasMore: boolean;
  radiusKm: number;
  tripType: "all" | TripType;
  countsByTripType: { all: number; intracity: number; intercity: number };
  passengerRoute: StreetRouteResult | null;
}

function getToken(): string | null {
  if (typeof window === "undefined") return null;
  return localStorage.getItem("rs_jwt");
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = getToken();
  const headers = new Headers(init.headers || {});
  if (!(init.body instanceof FormData) && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  if (token) headers.set("Authorization", `Bearer ${token}`);

  const resp = await fetch(`${API_URL}${path}`, { ...init, headers });
  const json = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    throw new Error(json?.error || `Request failed (${resp.status})`);
  }
  return json as T;
}

export const api = {
  auth: {
    register: (body: Record<string, unknown>) =>
      request<{ token: string; user: UserPublic }>("/api/auth/register", { method: "POST", body: JSON.stringify(body) }),
    login: (body: { email: string; password: string }) =>
      request<{ token: string; user: UserPublic }>("/api/auth/login", { method: "POST", body: JSON.stringify(body) }),
    me: () =>
      request<{ user: UserPublic; contacts: EmergencyContact[]; reviews: TrustReview[]; bookings: RideBooking[] }>("/api/auth/me"),
    updateProfile: (body: Record<string, unknown>) =>
      request<{ user: UserPublic }>("/api/auth/profile", { method: "PUT", body: JSON.stringify(body) }),
  },
  contacts: {
    list: () => request<{ contacts: EmergencyContact[] }>("/api/contacts"),
    add: (body: Omit<EmergencyContact, "id" | "userId">) =>
      request<{ contact: EmergencyContact }>("/api/contacts", { method: "POST", body: JSON.stringify(body) }),
    remove: (id: string) => request<{ deleted: boolean }>(`/api/contacts/${id}`, { method: "DELETE" }),
  },
  geo: {
    search: (q: string) => request<{ places: Array<{ name: string; lat: number; lng: number }> }>(`/api/geo/search?q=${encodeURIComponent(q)}`),
    route: (body: {
      origin: { lat: number; lng: number };
      destination: { lat: number; lng: number };
      vehicleType?: "car" | "bike";
      seats?: number;
      profile?: "driving" | "foot";
    }) => request<StreetRouteResult>("/api/geo/route", { method: "POST", body: JSON.stringify(body) }),
  },
  rides: {
    nearby: (params: Record<string, string | number | boolean | undefined>) => {
      const qs = new URLSearchParams();
      for (const [k, v] of Object.entries(params)) {
        if (v !== undefined && v !== "") qs.set(k, String(v));
      }
      return request<RideDiscoveryResponse>(`/api/rides/nearby?${qs.toString()}`);
    },
    match: (params: Record<string, string | number | boolean | undefined>) => {
      const qs = new URLSearchParams();
      for (const [k, v] of Object.entries(params)) {
        if (v !== undefined && v !== "") qs.set(k, String(v));
      }
      return request<RideDiscoveryResponse>(`/api/rides/match?${qs.toString()}`);
    },
    getById: (id: string) =>
      request<{ ride: RideRecord; messages: Array<{ id: string; senderId: string; senderName: string; body: string; createdAt: string }>; safetyEvents: SafetyEvent[] }>(`/api/rides/${id}`),
    publish: (body: Record<string, unknown>) =>
      request<{ ride: RideRecord; roadRoute: StreetRouteResult }>("/api/rides", { method: "POST", body: JSON.stringify(body) }),
  },
  bookings: {
    list: () => request<{ bookings: RideBooking[] }>("/api/bookings"),
    getById: (id: string) =>
      request<{ booking: RideBooking; messages: Array<{ id: string; senderId: string; senderName: string; body: string; createdAt: string }>; safetyEvents: SafetyEvent[] }>(`/api/bookings/${id}`),
    create: (body: Record<string, unknown>) =>
      request<{ booking: RideBooking }>("/api/bookings", { method: "POST", body: JSON.stringify(body) }),
    updateStatus: (id: string, status: string) =>
      request<{ booking: RideBooking }>(`/api/bookings/${id}/status`, { method: "PATCH", body: JSON.stringify({ status }) }),
    verifyPin: (id: string, pin: string) =>
      request<{ verified: boolean; booking: RideBooking }>(`/api/bookings/${id}/verify-pin`, { method: "POST", body: JSON.stringify({ pin }) }),
  },
  safety: {
    telemetry: (body: Record<string, unknown>) =>
      request<{ deviationMeters: number; anomalyStatus: string; alertEvent: SafetyEvent | null }>("/api/safety/telemetry", { method: "POST", body: JSON.stringify(body) }),
    sos: (body: Record<string, unknown>) =>
      request<{ event: SafetyEvent; emergencyLinks: { police: string; womenHelpline: string }; guardianUrl: string | null }>("/api/safety/sos", { method: "POST", body: JSON.stringify(body) }),
    guardianTrack: (token: string) =>
      request<{ booking: RideBooking; safetyEvents: SafetyEvent[] }>(`/api/guardian/${token}`),
  },
  ai: {
    parseIntent: (query: string) =>
      request<{ mode: "find" | "offer"; originQuery: string; destinationQuery: string; vehicleType: "car" | "bike" | "all"; seats: number; womenOnly: boolean; freeOnly: boolean; departureOffsetMin: number; engine: string }>("/api/ai/parse-intent", { method: "POST", body: JSON.stringify({ query }) }),
  },
  kyc: {
    verify: (formData: FormData) =>
      request<{ kyc: Record<string, unknown>; verdict: { summary: string; engine: string } }>("/api/kyc/verify", { method: "POST", body: formData }),
  },
  reviews: {
    create: (body: Record<string, unknown>) =>
      request<{ review: TrustReview }>("/api/reviews", { method: "POST", body: JSON.stringify(body) }),
  },
};
