"use client";
import { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { motion } from "framer-motion";
import { Bike, Car, Leaf, Mic, Moon, ShieldCheck, Sparkles, Star } from "lucide-react";
import type { GeoJsonLineString, LatLng, MatchedRide, StreetRouteResult } from "@routeshare/shared";
import { api } from "@/lib/api";
import { useAppStore } from "@/store/useAppStore";
import PlaceAutocomplete from "@/components/PlaceAutocomplete";

const RoadMap = dynamic(() => import("@/components/RoadMap"), {
  ssr: false,
  loading: () => <div className="h-[480px] rounded-2xl animate-pulse bg-slate-200 dark:bg-slate-800" />,
});

export default function DiscoverPage() {
  const router = useRouter();
  const { showToast } = useAppStore();

  const [roleTab, setRoleTab] = useState<"find" | "offer">("find");
  const [nlQuery, setNlQuery] = useState("");
  const [pickup, setPickup] = useState<{ name: string } & LatLng>({
    name: "Baner Balewadi, Pune",
    lat: 18.559,
    lng: 73.7868,
  });
  const [dropoff, setDropoff] = useState<{ name: string } & LatLng>({
    name: "Viman Nagar, Pune",
    lat: 18.5679,
    lng: 73.9143,
  });

  const [vehicleType, setVehicleType] = useState("all");
  const [freeOnly, setFreeOnly] = useState(false);
  const [womenOnly, setWomenOnly] = useState(false);
  const [verifiedOnly, setVerifiedOnly] = useState(false);
  const [nightSafe, setNightSafe] = useState(false);

  const [rides, setRides] = useState<MatchedRide[]>([]);
  const [selectedRide, setSelectedRide] = useState<MatchedRide | null>(null);
  const [passengerRoute, setPassengerRoute] = useState<StreetRouteResult | null>(null);
  const [loading, setLoading] = useState(true);

  const loadMatches = async () => {
    setLoading(true);
    try {
      const res = await api.rides.match({
        pickupLat: pickup.lat,
        pickupLng: pickup.lng,
        dropoffLat: dropoff.lat,
        dropoffLng: dropoff.lng,
        corridorMeters: 6000,
        vehicleType,
        freeOnly,
        womenOnly,
        verifiedOnly,
        nightSafe,
      });
      setRides(res.rides);
      setPassengerRoute(res.passengerRoute);
      setSelectedRide(res.rides[0] || null);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Could not fetch rides");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadMatches();
  }, [pickup, dropoff, vehicleType, freeOnly, womenOnly, verifiedOnly, nightSafe]);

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
      showToast(`AI Ride Bar (${parsed.engine}): filters & route synced`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "AI parsing error");
    }
  };

  const handleVoice = () => {
    const SR = (window as unknown as { SpeechRecognition?: new () => { lang: string; onresult: (e: { results: { [k: number]: { [k: number]: { transcript: string } } } }) => void; start: () => void }; webkitSpeechRecognition?: new () => { lang: string; onresult: (e: { results: { [k: number]: { [k: number]: { transcript: string } } } }) => void; start: () => void } }).SpeechRecognition || (window as unknown as { webkitSpeechRecognition?: new () => { lang: string; onresult: (e: { results: { [k: number]: { [k: number]: { transcript: string } } } }) => void; start: () => void } }).webkitSpeechRecognition;
    if (!SR) {
      showToast("Voice input not supported in this browser");
      return;
    }
    const rec = new SR();
    rec.lang = "en-IN";
    rec.onresult = (e) => setNlQuery(e.results[0][0].transcript);
    rec.start();
  };

  const activeDriverPoly: GeoJsonLineString | null = selectedRide?.routePolyline || null;
  const activeSharedPoly: GeoJsonLineString | null = selectedRide?.sharedSegmentPolyline || null;

  return (
    <div className="max-w-7xl mx-auto px-4 py-6 space-y-10">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Discovery Panel */}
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
                className="relative py-2 text-xs font-bold capitalize"
              >
                {roleTab === tab && (
                  <motion.div
                    layoutId="rolePill"
                    className="absolute inset-0 rounded-xl bg-[#0F766E]"
                    transition={{ type: "spring", stiffness: 360, damping: 30 }}
                  />
                )}
                <span className={`relative z-10 ${roleTab === tab ? "text-white" : "text-[var(--text-muted)]"}`}>
                  {tab === "find" ? "Find a Ride" : "Offer a Ride"}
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
              placeholder='Try: "Leaving college for Kharadi in 15 min, 1 bike seat"'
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

          {/* Structured Pickup & Dropoff */}
          <div className="rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-card)] p-4 space-y-3 shadow-[0_4px_24px_rgba(15,23,42,0.04)]">
            <PlaceAutocomplete
              label="Pickup Location"
              placeholder="Search street, metro, or area..."
              value={pickup.name}
              icon="pickup"
              allowGps
              onSelect={setPickup}
            />
            <PlaceAutocomplete
              label="Drop-off Destination"
              placeholder="Search destination..."
              value={dropoff.name}
              icon="dropoff"
              onSelect={setDropoff}
            />
            {passengerRoute && (
              <div className="flex items-center justify-between text-[11px] text-[var(--text-muted)] pt-1 border-t border-[var(--border-soft)] tabular-nums">
                <span>OSRM Street Distance: {passengerRoute.distanceKm} km</span>
                <span>Est. Drive: {passengerRoute.durationMin} min</span>
              </div>
            )}
          </div>

          {/* Filter Chips */}
          <div className="flex flex-wrap gap-1.5">
            {[
              { id: "all", label: "All", active: vehicleType === "all", onClick: () => setVehicleType("all") },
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

          {/* Ride Results */}
          <div className="space-y-3">
            {loading ? (
              Array.from({ length: 2 }).map((_, i) => (
                <div key={i} className="h-28 rounded-2xl animate-pulse bg-slate-200 dark:bg-slate-800" />
              ))
            ) : rides.length === 0 ? (
              <div className="rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-card)] p-6 text-center space-y-2">
                <p className="text-sm font-semibold">No matching corridor rides found yet</p>
                <p className="text-xs text-[var(--text-muted)]">
                  Try widening your pickup/drop-off points or publish your own route.
                </p>
                <Link
                  href="/rides/publish"
                  className="inline-block rounded-xl bg-[#0F766E] px-4 py-2 text-xs font-semibold text-white"
                >
                  Publish a Route
                </Link>
              </div>
            ) : (
              rides.map((ride, idx) => (
                <motion.div
                  key={ride.id}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: idx * 0.05 }}
                  onClick={() => setSelectedRide(ride)}
                  className={`cursor-pointer rounded-2xl border p-4 bg-[var(--bg-card)] transition shadow-[0_4px_24px_rgba(15,23,42,0.04)] ${
                    selectedRide?.id === ride.id ? "border-[#0F766E] ring-1 ring-[#0F766E]" : "border-[var(--border-soft)]"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-bold text-sm">{ride.driver?.fullName || "Verified Owner"}</span>
                        <span className="inline-flex items-center gap-0.5 rounded-full bg-[#DCFCE7] px-2 py-0.5 text-[10px] font-bold text-[#16A34A]">
                          <ShieldCheck className="w-3 h-3" /> KYC
                        </span>
                        <span className="inline-flex items-center gap-0.5 text-[11px] font-semibold tabular-nums">
                          <Star className="w-3 h-3 text-amber-400 fill-amber-400" /> {ride.driver?.trustScore || 4.9}
                        </span>
                        {ride.womenOnly && (
                          <span className="rounded-full bg-[#F3E8FF] px-2 py-0.5 text-[10px] font-bold text-[#7C3AED]">
                            Women-Only
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-[var(--text-muted)] mt-1 tabular-nums">
                        {ride.vehicleType === "bike" ? "Bike" : "Car"} • {ride.vehicleModel || ride.vehicleType} •{" "}
                        {ride.availableSeats} seat(s) •{" "}
                        <span className="text-[#16A34A] font-semibold">{ride.matchPercent}% corridor match</span>
                      </div>
                    </div>

                    <div className="text-right tabular-nums shrink-0">
                      {ride.isFree ? (
                        <span className="rounded-lg bg-[#DCFCE7] px-2 py-1 text-xs font-extrabold text-[#16A34A]">
                          FREE
                        </span>
                      ) : (
                        <>
                          <div className="text-lg font-extrabold text-[#0F766E]">₹{ride.pricePerSeatInr}</div>
                          <div className="text-[10px] text-[var(--text-muted)]">≤50% fuel cap</div>
                        </>
                      )}
                    </div>
                  </div>

                  <div className="mt-3 pt-2.5 border-t border-[var(--border-soft)] flex items-center justify-between gap-2 text-xs">
                    <div className="truncate">
                      <span className="font-semibold text-[#0F766E]">{ride.originName}</span> → {ride.destName}
                    </div>
                    <Link
                      href={`/rides/${ride.id}?pLat=${pickup.lat}&pLng=${pickup.lng}&dLat=${dropoff.lat}&dLng=${dropoff.lng}&pName=${encodeURIComponent(pickup.name)}&dName=${encodeURIComponent(dropoff.name)}`}
                      className="rounded-xl bg-[#0F766E] hover:bg-[#0D9488] px-3 py-1.5 text-xs font-semibold text-white shrink-0"
                    >
                      View Corridor
                    </Link>
                  </div>
                </motion.div>
              ))
            )}
          </div>
        </div>

        {/* Right Street-Wise Leaflet Map */}
        <div className="lg:col-span-7 space-y-3 lg:sticky lg:top-20">
          <RoadMap
            center={pickup}
            driverRoadPolyline={activeDriverPoly}
            sharedSegmentPolyline={activeSharedPoly}
            passengerRoadPolyline={passengerRoute?.polyline}
            pickupPin={pickup}
            dropoffPin={dropoff}
          />
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-card)] px-4 py-2.5 text-xs text-[var(--text-muted)]">
            <div className="flex items-center gap-4">
              <span className="flex items-center gap-1.5">
                <span className="w-3 h-1 bg-[#0F766E] inline-block rounded" /> Driver OSRM Road
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-3 h-1.5 bg-[#16A34A] inline-block rounded" /> Shared Corridor Segment
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-3 h-1 bg-[#0284C7] inline-block rounded" /> Your OSRM Route
              </span>
            </div>
            <span>Zero straight lines — 100% real streets</span>
          </div>
        </div>
      </div>

      {/* Below-the-fold Impact Metrics */}
      <section className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-4 border-t border-[var(--border-soft)]">
        {[
          {
            title: "50–100% Lower Travel Cost",
            desc: "Strict server-enforced fuel sharing capped at <= 50% of commercial cab fares, or ₹0 free community seats.",
          },
          {
            title: "Middle-Segment Polyline Matching",
            desc: "PostGIS ST_DWithin & ST_LineLocatePoint match pickups and drop-offs along any overlapping portion of an OSRM route.",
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
