"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { motion } from "framer-motion";
import {
  ArrowUpDown,
  Bike,
  Car,
  Compass,
  Leaf,
  LocateFixed,
  Mic,
  Moon,
  Navigation,
  Radar,
  Route,
  ShieldCheck,
  Sparkles,
  Star,
} from "lucide-react";
import type { GeoJsonLineString, LatLng, MatchedRide, StreetRouteResult, TripType } from "@routeshare/shared";
import { api } from "@/lib/api";
import { useAppStore } from "@/store/useAppStore";
import PlaceAutocomplete from "@/components/PlaceAutocomplete";
import type { NearbyMapPin } from "@/components/RoadMap";

const RoadMap = dynamic(() => import("@/components/RoadMap"), {
  ssr: false,
  loading: () => <div className="h-[480px] rounded-2xl animate-pulse bg-slate-200 dark:bg-slate-800" />,
});

const DEFAULT_HUB: { name: string } & LatLng = {
  name: "Shivajinagar / Pune Center",
  lat: 18.5204,
  lng: 73.8567,
};

const RADII_KM = [1, 2, 3, 4, 5] as const;

type SortKey = "nearest_road" | "earliest" | "lowest_fare" | "highest_trust";

export default function DiscoverPage() {
  const router = useRouter();
  const { showToast } = useAppStore();

  const [roleTab, setRoleTab] = useState<"find" | "offer">("find");
  const [nlQuery, setNlQuery] = useState("");
  const [pickup, setPickup] = useState<{ name: string } & LatLng>(DEFAULT_HUB);
  const [dropoff, setDropoff] = useState<({ name: string } & LatLng) | null>(null);
  const [destTextFilter, setDestTextFilter] = useState("");

  const [tripType, setTripType] = useState<"all" | TripType>("all");
  const [radiusKm, setRadiusKm] = useState<number>(3);
  const [sortBy, setSortBy] = useState<SortKey>("nearest_road");
  const [gpsLoading, setGpsLoading] = useState(false);

  const [vehicleType, setVehicleType] = useState("all");
  const [freeOnly, setFreeOnly] = useState(false);
  const [womenOnly, setWomenOnly] = useState(false);
  const [verifiedOnly, setVerifiedOnly] = useState(false);
  const [nightSafe, setNightSafe] = useState(false);

  const [rides, setRides] = useState<MatchedRide[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [countsByTripType, setCountsByTripType] = useState({ all: 0, intracity: 0, intercity: 0 });
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [selectedRide, setSelectedRide] = useState<MatchedRide | null>(null);
  const [accessPolyline, setAccessPolyline] = useState<GeoJsonLineString | null>(null);
  const [passengerRoute, setPassengerRoute] = useState<StreetRouteResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);

  const accessCacheRef = useRef(new Map<string, GeoJsonLineString>());

  const fetchNearbyRides = async (targetPage: number, append: boolean) => {
    if (append) setLoadingMore(true);
    else setLoading(true);
    try {
      const res = await api.rides.nearby({
        lat: pickup.lat,
        lng: pickup.lng,
        radiusKm,
        destLat: dropoff?.lat,
        destLng: dropoff?.lng,
        destQuery: !dropoff && destTextFilter.trim() ? destTextFilter.trim() : undefined,
        tripType,
        vehicleType,
        freeOnly,
        womenOnly,
        verifiedOnly,
        nightSafe,
        sort: sortBy,
        page: targetPage,
        limit: 12,
      });

      setTotalCount(res.totalCount);
      setCountsByTripType(res.countsByTripType);
      setHasMore(res.hasMore);
      setPage(res.page);
      setPassengerRoute(res.passengerRoute);

      if (append) {
        setRides((prev) => [...prev, ...res.rides]);
      } else {
        setRides(res.rides);
        const first = res.rides[0] || null;
        setSelectedRide(first);
        setAccessPolyline(first?.pickupAccessPolyline || first?.walkingAccessPolyline || null);
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Could not load nearby rides");
    } finally {
      setLoading(false);
      setLoadingMore(false);
    }
  };

  useEffect(() => {
    fetchNearbyRides(1, false);
  }, [pickup, dropoff, radiusKm, tripType, vehicleType, freeOnly, womenOnly, verifiedOnly, nightSafe, sortBy, destTextFilter]);

  // Fetch exact OSRM road-snapped access path whenever the user clicks/hovers a different ride card
  useEffect(() => {
    if (!selectedRide) {
      setAccessPolyline(null);
      return;
    }
    const existing = selectedRide.pickupAccessPolyline || selectedRide.walkingAccessPolyline;
    if (existing) {
      setAccessPolyline(existing);
      return;
    }
    if (selectedRide.pickupRoadKm <= 0.04) {
      setAccessPolyline(null);
      return;
    }
    const key = `${pickup.lat.toFixed(4)},${pickup.lng.toFixed(4)}->${selectedRide.snappedPickup.lat.toFixed(4)},${selectedRide.snappedPickup.lng.toFixed(4)}`;
    const cached = accessCacheRef.current.get(key);
    if (cached) {
      setAccessPolyline(cached);
      return;
    }

    let cancelled = false;
    api.geo
      .route({ origin: pickup, destination: selectedRide.snappedPickup, profile: "driving" })
      .then((res) => {
        if (cancelled) return;
        accessCacheRef.current.set(key, res.polyline);
        setAccessPolyline(res.polyline);
      })
      .catch(() => {
        if (!cancelled) setAccessPolyline(null);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedRide?.id, pickup.lat, pickup.lng]);

  const handleUseCurrentLocation = () => {
    if (!navigator.geolocation) {
      setPickup(DEFAULT_HUB);
      showToast("Browser geolocation unsupported — centered on Shivajinagar / Pune Center");
      return;
    }
    setGpsLoading(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGpsLoading(false);
        setPickup({
          name: "My Current GPS Location",
          lat: Number(pos.coords.latitude.toFixed(5)),
          lng: Number(pos.coords.longitude.toFixed(5)),
        });
        showToast(`GPS locked — showing rides within ${radiusKm} km`);
      },
      () => {
        setGpsLoading(false);
        setPickup(DEFAULT_HUB);
        showToast("Location permission denied — using Shivajinagar / Pune Center");
      },
      { enableHighAccuracy: true, timeout: 5500 }
    );
  };

  const handleNlSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nlQuery.trim()) return;
    try {
      const parsed = await api.ai.parseIntent(nlQuery);
      if (parsed.vehicleType !== "all") setVehicleType(parsed.vehicleType);
      setWomenOnly(parsed.womenOnly);
      setFreeOnly(parsed.freeOnly);
      if (parsed.mode === "offer") {
        router.push("/rides/publish");
        return;
      }
      if (parsed.originQuery) {
        const g1 = await api.geo.search(parsed.originQuery);
        if (g1.places[0]) setPickup(g1.places[0]);
      }
      if (parsed.destinationQuery) {
        const g2 = await api.geo.search(parsed.destinationQuery);
        if (g2.places[0]) setDropoff(g2.places[0]);
      }
      showToast(`AI Ride Bar (${parsed.engine}): synced filters & street route`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "AI parsing error");
    }
  };

  const handleVoice = () => {
    const SR =
      (
        window as unknown as {
          SpeechRecognition?: new () => { lang: string; onresult: (e: { results: { [k: number]: { [k: number]: { transcript: string } } } }) => void; start: () => void };
          webkitSpeechRecognition?: new () => { lang: string; onresult: (e: { results: { [k: number]: { [k: number]: { transcript: string } } } }) => void; start: () => void };
        }
      ).SpeechRecognition ||
      (
        window as unknown as {
          webkitSpeechRecognition?: new () => { lang: string; onresult: (e: { results: { [k: number]: { [k: number]: { transcript: string } } } }) => void; start: () => void };
        }
      ).webkitSpeechRecognition;
    if (!SR) {
      showToast("Voice input not supported in this browser");
      return;
    }
    const rec = new SR();
    rec.lang = "en-IN";
    rec.onresult = (e) => setNlQuery(e.results[0][0].transcript);
    rec.start();
  };

  const nearbyPins: NearbyMapPin[] = useMemo(
    () =>
      rides.map((r) => ({
        id: r.id,
        lat: r.snappedPickup.lat,
        lng: r.snappedPickup.lng,
        label: r.originName.split(",")[0],
        tripType: r.tripType,
        isFree: r.isFree,
        pricePerSeatInr: r.pricePerSeatInr,
        pickupRoadKm: r.pickupRoadKm,
        pickupRoadEstimated: r.pickupRoadEstimated,
        selected: selectedRide?.id === r.id,
      })),
    [rides, selectedRide?.id]
  );

  const activeDriverPoly: GeoJsonLineString | null = selectedRide?.routePolyline || null;
  const activeSharedPoly: GeoJsonLineString | null = selectedRide?.sharedSegmentPolyline || null;
  const modeLabel = tripType === "intracity" ? "Intracity" : tripType === "intercity" ? "Intercity" : "";

  return (
    <div className="max-w-7xl mx-auto px-4 py-6 space-y-10">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Discovery & Radar Controls */}
        <div className="lg:col-span-5 space-y-4">
          {/* Segmented Role Switcher */}
          <div className="grid grid-cols-2 rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-card)] p-1">
            {(["find", "offer"] as const).map((tab) => (
              <button
                key={tab}
                onClick={() => {
                  setRoleTab(tab);
                  if (tab === "offer") router.push("/rides/publish");
                }}
                className="relative py-2 text-xs font-bold"
              >
                {roleTab === tab && (
                  <motion.div
                    layoutId="rolePill"
                    className="absolute inset-0 rounded-xl bg-[#0F766E]"
                    transition={{ type: "spring", stiffness: 360, damping: 30 }}
                  />
                )}
                <span className={`relative z-10 ${roleTab === tab ? "text-white" : "text-[var(--text-muted)]"}`}>
                  {tab === "find" ? "Find Nearby Rides" : "Offer Spare Seats"}
                </span>
              </button>
            ))}
          </div>

          {/* Animated Trip Type Mode Switcher: All | Intracity | Intercity */}
          <div className="grid grid-cols-3 rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-card)] p-1">
            {(
              [
                { id: "all", label: "All", count: countsByTripType.all },
                { id: "intracity", label: "Intracity", count: countsByTripType.intracity },
                { id: "intercity", label: "Intercity", count: countsByTripType.intercity },
              ] as const
            ).map((mode) => (
              <button
                key={mode.id}
                onClick={() => setTripType(mode.id)}
                className="relative py-2 px-2 text-xs font-bold flex items-center justify-center gap-1.5"
              >
                {tripType === mode.id && (
                  <motion.div
                    layoutId="tripTypePill"
                    className="absolute inset-0 rounded-xl bg-[#0F766E]/12 border border-[#0F766E]/35"
                    transition={{ type: "spring", stiffness: 380, damping: 32 }}
                  />
                )}
                <span
                  className={`relative z-10 ${
                    tripType === mode.id ? "text-[#0F766E]" : "text-[var(--text-muted)]"
                  }`}
                >
                  {mode.label}
                </span>
                <span className="relative z-10 rounded-full bg-black/5 dark:bg-white/10 px-1.5 py-0.5 text-[10px] tabular-nums">
                  {mode.count}
                </span>
              </button>
            ))}
          </div>

          {/* AI Natural Language & Voice Ride Bar */}
          <form
            onSubmit={handleNlSubmit}
            className="flex items-center gap-2 rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-card)] p-2 shadow-sm"
          >
            <Sparkles className="w-4 h-4 text-[#0F766E] ml-2 shrink-0" />
            <input
              value={nlQuery}
              onChange={(e) => setNlQuery(e.target.value)}
              placeholder='Try: "Leaving Shivajinagar for Kharadi in 15m, 1 bike seat"'
              className="w-full bg-transparent text-xs sm:text-sm outline-none"
            />
            <button type="button" onClick={handleVoice} className="p-2 rounded-xl hover:bg-black/5">
              <Mic className="w-4 h-4 text-[var(--text-muted)]" />
            </button>
            <motion.button
              whileTap={{ scale: 0.97 }}
              type="submit"
              className="rounded-xl bg-[#0F766E] hover:bg-[#0D9488] px-3.5 py-2 text-xs font-semibold text-white"
            >
              Parse
            </motion.button>
          </form>

          {/* Radar Location + 1–5 km Selector + Optional Destination */}
          <div className="rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-card)] p-4 space-y-3 shadow-[0_4px_24px_rgba(15,23,42,0.04)]">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0F766E]">
                <Radar className="w-4 h-4" /> Nearby Radar Center
              </span>
              <button
                type="button"
                onClick={handleUseCurrentLocation}
                disabled={gpsLoading}
                className="inline-flex items-center gap-1 rounded-xl bg-[#0F766E]/10 hover:bg-[#0F766E]/20 px-2.5 py-1 text-[11px] font-bold text-[#0F766E]"
              >
                <LocateFixed className="w-3.5 h-3.5" />
                {gpsLoading ? "Locating..." : "Use My Current Location"}
              </button>
            </div>

            <PlaceAutocomplete
              label="Origin / Current Location (or click anywhere on map)"
              placeholder="Search neighborhood, campus, or city..."
              value={pickup.name}
              icon="pickup"
              allowGps
              onSelect={setPickup}
              onGpsError={(msg) => {
                setPickup(DEFAULT_HUB);
                showToast(msg);
              }}
            />

            {/* 1, 2, 3, 4, 5 km Interactive Radius Chips */}
            <div className="space-y-1.5 pt-1">
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-semibold text-[var(--text-muted)]">Search Radius (road corridor)</span>
                <span className="font-bold text-[#0F766E] tabular-nums">
                  {totalCount} {modeLabel} rides within {radiusKm} km
                </span>
              </div>
              <div className="grid grid-cols-5 gap-1.5">
                {RADII_KM.map((km) => (
                  <button
                    key={km}
                    type="button"
                    onClick={() => setRadiusKm(km)}
                    className={`rounded-xl py-1.5 text-xs font-bold tabular-nums border transition ${
                      radiusKm === km
                        ? "bg-[#0F766E] border-[#0F766E] text-white shadow-sm"
                        : "border-[var(--border-soft)] bg-[var(--bg-canvas)] text-[var(--text-muted)] hover:border-[#0F766E]"
                    }`}
                  >
                    {km} km
                  </button>
                ))}
              </div>
            </div>

            <PlaceAutocomplete
              label={
                tripType === "intercity"
                  ? "Destination City / Highway Stop (Optional)"
                  : "Drop-off Destination (Optional — leave blank for all nearby)"
              }
              placeholder={
                tripType === "intercity"
                  ? "All destinations or pick city (e.g., Mumbai, Nashik, Satara)..."
                  : "Leave blank to browse all nearby street rides..."
              }
              value={dropoff?.name || destTextFilter}
              icon="dropoff"
              clearable
              onSelect={(place) => {
                setDestTextFilter("");
                setDropoff(place);
              }}
              onClear={() => {
                setDropoff(null);
                setDestTextFilter("");
                setPassengerRoute(null);
              }}
            />

            {tripType === "intercity" && !dropoff && (
              <input
                value={destTextFilter}
                onChange={(e) => setDestTextFilter(e.target.value)}
                placeholder="Quick filter destination name (e.g., Mumbai, Satara, Nashik)..."
                className="w-full rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)] px-3 py-1.5 text-xs outline-none focus:border-[#0F766E]"
              />
            )}

            {passengerRoute && dropoff && (
              <div className="flex items-center justify-between text-[11px] text-[#0284C7] font-semibold pt-1 border-t border-[var(--border-soft)] tabular-nums">
                <span>Your OSRM Street Route: {passengerRoute.distanceKm} km</span>
                <span>Est. Drive: {passengerRoute.durationMin} min</span>
              </div>
            )}
          </div>

          {/* Filter Chips & Sort Controls */}
          <div className="space-y-2.5">
            <div className="flex flex-wrap gap-1.5">
              {[
                { id: "all", label: "All Vehicles", active: vehicleType === "all", onClick: () => setVehicleType("all") },
                { id: "car", label: "Car", icon: Car, active: vehicleType === "car", onClick: () => setVehicleType("car") },
                { id: "bike", label: "Bike", icon: Bike, active: vehicleType === "bike", onClick: () => setVehicleType("bike") },
                { id: "free", label: "Free Only", active: freeOnly, onClick: () => setFreeOnly(!freeOnly) },
                { id: "women", label: "Women-Only", active: womenOnly, onClick: () => setWomenOnly(!womenOnly) },
                { id: "kyc", label: "Verified KYC", active: verifiedOnly, onClick: () => setVerifiedOnly(!verifiedOnly) },
                { id: "night", label: "Night Safe", icon: Moon, active: nightSafe, onClick: () => setNightSafe(!nightSafe) },
              ].map((chip) => {
                const Icon = chip.icon;
                return (
                  <button
                    key={chip.id}
                    onClick={chip.onClick}
                    className={`flex items-center gap-1 rounded-full px-3 py-1.5 text-xs font-semibold border transition ${
                      chip.active
                        ? chip.id === "women"
                          ? "bg-[#F3E8FF] border-[#7C3AED] text-[#7C3AED]"
                          : chip.id === "free"
                          ? "bg-[#DCFCE7] border-[#16A34A] text-[#16A34A]"
                          : "bg-[#0F766E] border-[#0F766E] text-white"
                        : "border-[var(--border-soft)] bg-[var(--bg-card)] text-[var(--text-muted)]"
                    }`}
                  >
                    {Icon && <Icon className="w-3.5 h-3.5" />}
                    {chip.label}
                  </button>
                );
              })}
            </div>

            <div className="flex items-center justify-between gap-2 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-card)] px-3 py-2 text-xs">
              <span className="inline-flex items-center gap-1 text-[var(--text-muted)] font-medium">
                <ArrowUpDown className="w-3.5 h-3.5" /> Sort by
              </span>
              <div className="flex flex-wrap gap-1">
                {(
                  [
                    { id: "nearest_road", label: "Nearest by Road" },
                    { id: "earliest", label: "Earliest" },
                    { id: "lowest_fare", label: "Lowest Fare" },
                    { id: "highest_trust", label: "Trust Score" },
                  ] as const
                ).map((s) => (
                  <button
                    key={s.id}
                    onClick={() => setSortBy(s.id)}
                    className={`rounded-lg px-2 py-1 text-[11px] font-semibold transition ${
                      sortBy === s.id
                        ? "bg-[#0F766E] text-white"
                        : "text-[var(--text-muted)] hover:bg-black/5"
                    }`}
                  >
                    {s.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Ride Results */}
          <div className="space-y-3">
            {loading ? (
              Array.from({ length: 3 }).map((_, i) => (
                <div key={i} className="h-32 rounded-2xl animate-pulse bg-slate-200 dark:bg-slate-800" />
              ))
            ) : rides.length === 0 ? (
              <div className="rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-card)] p-6 text-center space-y-2">
                <p className="text-sm font-semibold">No rides within {radiusKm} km matching filters</p>
                <p className="text-xs text-[var(--text-muted)]">
                  Try expanding to 5 km, clearing destination, or switching between Intracity & Intercity.
                </p>
                <div className="flex items-center justify-center gap-2 pt-1">
                  {radiusKm < 5 && (
                    <button
                      onClick={() => setRadiusKm(5)}
                      className="rounded-xl border border-[#0F766E] px-3.5 py-2 text-xs font-semibold text-[#0F766E]"
                    >
                      Expand to 5 km
                    </button>
                  )}
                  <Link
                    href="/rides/publish"
                    className="rounded-xl bg-[#0F766E] px-4 py-2 text-xs font-semibold text-white"
                  >
                    Publish a Route
                  </Link>
                </div>
              </div>
            ) : (
              <>
                {rides.map((ride, idx) => {
                  const depTime = new Date(ride.departureTime).toLocaleTimeString([], {
                    hour: "2-digit",
                    minute: "2-digit",
                  });
                  const pickupAwayLabel = ride.pickupRoadEstimated
                    ? `~${ride.pickupRoadKm.toFixed(1)} km est.`
                    : `${ride.pickupRoadKm.toFixed(1)} km away (by road)`;

                  return (
                    <motion.div
                      key={ride.id}
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ delay: Math.min(idx * 0.03, 0.25) }}
                      onClick={() => setSelectedRide(ride)}
                      onMouseEnter={() => setSelectedRide(ride)}
                      className={`cursor-pointer rounded-2xl border p-4 bg-[var(--bg-card)] transition shadow-[0_4px_24px_rgba(15,23,42,0.04)] ${
                        selectedRide?.id === ride.id
                          ? "border-[#0F766E] ring-1 ring-[#0F766E]"
                          : "border-[var(--border-soft)] hover:border-[#0F766E]/50"
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-bold text-sm">{ride.driver?.fullName || "Verified Owner"}</span>
                            {ride.driver?.kycStatus === "verified" && (
                              <span className="inline-flex items-center gap-0.5 rounded-full bg-[#DCFCE7] px-2 py-0.5 text-[10px] font-bold text-[#16A34A]">
                                <ShieldCheck className="w-3 h-3" /> Verified KYC
                              </span>
                            )}
                            <span
                              className={`inline-flex items-center gap-0.5 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                                ride.tripType === "intercity"
                                  ? "bg-indigo-500/15 text-indigo-600 dark:text-indigo-300"
                                  : "bg-teal-500/15 text-[#0F766E]"
                              }`}
                            >
                              {ride.tripType === "intercity" ? "Intercity" : "Intracity"}
                            </span>
                            {ride.womenOnly && (
                              <span className="rounded-full bg-[#F3E8FF] px-2 py-0.5 text-[10px] font-bold text-[#7C3AED]">
                                Women-Only
                              </span>
                            )}
                            {ride.isNightRide && (
                              <span className="rounded-full bg-slate-800 text-amber-300 px-2 py-0.5 text-[10px] font-bold">
                                Night Safe
                              </span>
                            )}
                          </div>

                          <div className="text-xs text-[var(--text-muted)] mt-1 flex flex-wrap items-center gap-2 tabular-nums">
                            <span className="inline-flex items-center gap-0.5 font-semibold text-[var(--text-main)]">
                              <Star className="w-3 h-3 text-amber-400 fill-amber-400" /> {ride.driver?.trustScore || 4.9}
                            </span>
                            <span>
                              • {ride.vehicleType === "bike" ? "Bike" : "Car"} ({ride.vehicleModel || ride.vehicleType})
                            </span>
                            <span>• {depTime}</span>
                            <span>• {ride.availableSeats} seat(s)</span>
                          </div>
                        </div>

                        <div className="text-right tabular-nums shrink-0">
                          {ride.isFree ? (
                            <span className="rounded-lg bg-[#DCFCE7] px-2.5 py-1 text-xs font-extrabold text-[#16A34A]">
                              FREE
                            </span>
                          ) : (
                            <>
                              <div className="text-lg font-extrabold text-[#0F766E]">₹{ride.pricePerSeatInr}</div>
                              <div className="text-[10px] text-[var(--text-muted)]">≤50% cap</div>
                            </>
                          )}
                        </div>
                      </div>

                      {/* Exact Tabular-Numeral Road KM Badges */}
                      <div className="mt-2.5 flex flex-wrap gap-1.5 text-[11px] tabular-nums">
                        <span className="inline-flex items-center gap-1 rounded-lg bg-[#0F766E]/10 text-[#0F766E] px-2 py-0.5 font-semibold">
                          <Navigation className="w-3 h-3" /> {pickupAwayLabel}
                        </span>
                        <span className="inline-flex items-center gap-1 rounded-lg bg-[#16A34A]/10 text-[#16A34A] px-2 py-0.5 font-semibold">
                          <Route className="w-3 h-3" />
                          {dropoff
                            ? `${ride.sharedRouteRoadKm.toFixed(1)} km shared ride (${ride.matchPercent}% match)`
                            : `${(ride.totalRouteRoadKm || ride.distanceKm).toFixed(1)} km route`}
                        </span>
                      </div>

                      <div className="mt-3 pt-2.5 border-t border-[var(--border-soft)] flex items-center justify-between gap-2 text-xs">
                        <div className="truncate">
                          <span className="font-semibold text-[#0F766E]">{ride.originName}</span> → {ride.destName}
                        </div>
                        <Link
                          href={
                            dropoff
                              ? `/rides/${ride.id}?pLat=${pickup.lat}&pLng=${pickup.lng}&dLat=${dropoff.lat}&dLng=${dropoff.lng}&pName=${encodeURIComponent(pickup.name)}&dName=${encodeURIComponent(dropoff.name)}`
                              : `/rides/${ride.id}?pLat=${pickup.lat}&pLng=${pickup.lng}&pName=${encodeURIComponent(pickup.name)}`
                          }
                          className="rounded-xl bg-[#0F766E] hover:bg-[#0D9488] px-3 py-1.5 text-xs font-semibold text-white shrink-0"
                        >
                          View Corridor
                        </Link>
                      </div>
                    </motion.div>
                  );
                })}

                {hasMore && (
                  <button
                    type="button"
                    disabled={loadingMore}
                    onClick={() => fetchNearbyRides(page + 1, true)}
                    className="w-full rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-card)] hover:border-[#0F766E] py-3 text-xs font-bold text-[#0F766E] tabular-nums disabled:opacity-50"
                  >
                    {loadingMore
                      ? "Loading more street routes..."
                      : `Load More Rides (${Math.max(0, totalCount - rides.length)} remaining)`}
                  </button>
                )}
              </>
            )}
          </div>
        </div>

        {/* Right Street-Wise Leaflet Radar Map */}
        <div className="lg:col-span-7 space-y-3 lg:sticky lg:top-20">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-card)] px-4 py-2.5 text-xs">
            <div className="flex items-center gap-2 font-semibold">
              <Compass className="w-4 h-4 text-[#0F766E]" />
              <span className="tabular-nums">
                Active Radar: {radiusKm} km • Showing {rides.length} of {totalCount} {modeLabel || "nearby"} rides
              </span>
            </div>
            <span className="text-[var(--text-muted)]">Click map to move radar center • Click pins to inspect</span>
          </div>

          <RoadMap
            center={pickup}
            userLocation={pickup}
            radiusKm={radiusKm}
            nearbyPins={nearbyPins}
            driverRoadPolyline={activeDriverPoly}
            sharedSegmentPolyline={activeSharedPoly}
            passengerRoadPolyline={passengerRoute?.polyline}
            walkingPolyline={accessPolyline}
            pickupPin={pickup}
            dropoffPin={dropoff}
            onMapClick={(coords) => {
              setPickup({
                name: `Pinned Location (${coords.lat.toFixed(4)}, ${coords.lng.toFixed(4)})`,
                lat: Number(coords.lat.toFixed(5)),
                lng: Number(coords.lng.toFixed(5)),
              });
            }}
            onSelectPin={(rideId) => {
              const found = rides.find((r) => r.id === rideId);
              if (found) setSelectedRide(found);
            }}
          />

          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-card)] px-4 py-2.5 text-xs text-[var(--text-muted)]">
            <div className="flex flex-wrap items-center gap-4">
              <span className="flex items-center gap-1.5">
                <span className="w-3 h-1 bg-[#0F766E] inline-block rounded" /> Driver OSRM Road
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-3 h-1.5 bg-[#16A34A] inline-block rounded" /> Shared Corridor
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-3 h-1 bg-[#D97706] inline-block rounded" /> Road Access Path
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-3 h-1 bg-[#0284C7] inline-block rounded" /> Your OSRM Route
              </span>
            </div>
            <span>Exact OSRM Road Distances — Zero straight lines</span>
          </div>
        </div>
      </div>

      {/* Below-the-fold Impact Metrics */}
      <section className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-4 border-t border-[var(--border-soft)]">
        {[
          {
            title: "1–5 km Live Radius Radar",
            desc: "PostGIS ST_DWithin spherical corridor discovery combined with real OSRM road-network distances from your GPS pin.",
          },
          {
            title: "Intracity & Intercity Corridors",
            desc: "Browse all local street shares without a destination or filter long-distance town-to-town expressway rides.",
          },
          {
            title: "24/7 Dual KYC & Night Telemetry",
            desc: "4-digit Boarding PIN, Women-Only filter, Guardian Live Tracking, Route-Deviation detection & One-Tap SOS.",
          },
        ].map((card) => (
          <div
            key={card.title}
            className="rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-card)] p-5 space-y-1.5"
          >
            <div className="flex items-center gap-2 font-bold text-sm text-[#0F766E]">
              <Leaf className="w-4 h-4" /> {card.title}
            </div>
            <p className="text-xs text-[var(--text-muted)] leading-relaxed">{card.desc}</p>
          </div>
        ))}
      </section>
    </div>
  );
}
