"use client";
import { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { motion } from "framer-motion";
import { Bike, Car, Moon, Shield } from "lucide-react";
import { isNightHour, type LatLng, type StreetRouteResult } from "@routeshare/shared";
import { api } from "@/lib/api";
import { useAppStore } from "@/store/useAppStore";
import PlaceAutocomplete from "@/components/PlaceAutocomplete";

const RoadMap = dynamic(() => import("@/components/RoadMap"), { ssr: false });

export default function PublishRidePage() {
  const router = useRouter();
  const { user, setAuthOpen, showToast } = useAppStore();

  const [origin, setOrigin] = useState<{ name: string } & LatLng>({
    name: "Shivajinagar, Pune",
    lat: 18.5308,
    lng: 73.8475,
  });
  const [dest, setDest] = useState<{ name: string } & LatLng>({
    name: "Hinjewadi Phase 2, Pune",
    lat: 18.5913,
    lng: 73.7389,
  });
  const [tripTypeMode, setTripTypeMode] = useState<"auto" | "intracity" | "intercity">("auto");
  const [vehicleType, setVehicleType] = useState<"car" | "bike">("car");
  const [vehicleModel, setVehicleModel] = useState("Tata Nexon EV");
  const [totalSeats, setTotalSeats] = useState(2);
  const [departureTime, setDepartureTime] = useState(() => {
    const d = new Date(Date.now() + 20 * 60000);
    return d.toISOString().slice(0, 16);
  });
  const [isFree, setIsFree] = useState(false);
  const [pricePerSeatInr, setPricePerSeatInr] = useState(40);
  const [womenOnly, setWomenOnly] = useState(false);
  const [notes, setNotes] = useState("");
  const [roadRoute, setRoadRoute] = useState<StreetRouteResult | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    let cancelled = false;
    api.geo
      .route({ origin, destination: dest, vehicleType, seats: totalSeats, profile: "driving" })
      .then((res) => {
        if (cancelled) return;
        setRoadRoute(res);
        setPricePerSeatInr((prev) => Math.min(res.fareCap.maxAllowedCapInr, Math.max(10, prev)));
      })
      .catch((err) => {
        if (!cancelled) showToast(err instanceof Error ? err.message : "Road routing temporarily unavailable — retrying");
      });
    return () => {
      cancelled = true;
    };
  }, [origin, dest, vehicleType, totalSeats]);

  const maxCap = roadRoute?.fareCap.maxAllowedCapInr ?? 80;
  const commercial = roadRoute?.fareCap.commercialFareInr ?? 200;
  const savingsPct = Math.round((1 - (isFree ? 0 : pricePerSeatInr) / Math.max(1, commercial)) * 100);
  const nightBadge = isNightHour(departureTime);

  const resolvedTripType =
    tripTypeMode === "auto"
      ? (roadRoute?.distanceKm ?? 0) >= 35
        ? "intercity"
        : "intracity"
      : tripTypeMode;

  const handlePublish = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      setAuthOpen(true);
      showToast("Please sign in to publish a route");
      return;
    }
    setSubmitting(true);
    try {
      const res = await api.rides.publish({
        tripType: resolvedTripType,
        vehicleType,
        vehicleModel,
        originName: origin.name,
        destName: dest.name,
        origin: { lat: origin.lat, lng: origin.lng },
        dest: { lat: dest.lat, lng: dest.lng },
        departureTime: new Date(departureTime).toISOString(),
        totalSeats,
        isFree,
        pricePerSeatInr: isFree ? 0 : Math.min(maxCap, pricePerSeatInr),
        womenOnly,
        notes,
      });
      showToast("Street-wise route published!");
      router.push(`/rides/${res.ride.id}`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Failed to publish ride");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 py-6 grid grid-cols-1 lg:grid-cols-12 gap-6">
      <form
        onSubmit={handlePublish}
        className="lg:col-span-5 rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-card)] p-5 space-y-4 shadow-[0_4px_24px_rgba(15,23,42,0.04)]"
      >
        <div className="flex items-center justify-between">
          <h1 className="text-lg font-extrabold">Offer Spare Seats</h1>
          {nightBadge && (
            <span className="inline-flex items-center gap-1 rounded-full bg-[#111827] text-amber-300 px-2.5 py-1 text-[11px] font-bold">
              <Moon className="w-3 h-3" /> Night-Safe Auto Tag
            </span>
          )}
        </div>

        <PlaceAutocomplete label="Origin" placeholder="Start point" value={origin.name} icon="pickup" allowGps onSelect={setOrigin} />
        <PlaceAutocomplete label="Destination" placeholder="End point" value={dest.name} icon="dropoff" onSelect={setDest} />

        <div className="grid grid-cols-3 gap-1.5 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)] p-1">
          {(
            [
              { id: "auto", label: `Auto (${(roadRoute?.distanceKm ?? 0) >= 35 ? "Intercity" : "Intracity"})` },
              { id: "intracity", label: "Intracity" },
              { id: "intercity", label: "Intercity" },
            ] as const
          ).map((mode) => (
            <button
              key={mode.id}
              type="button"
              onClick={() => setTripTypeMode(mode.id)}
              className={`rounded-lg py-1.5 text-[11px] font-bold transition ${
                tripTypeMode === mode.id
                  ? "bg-[#0F766E] text-white"
                  : "text-[var(--text-muted)] hover:text-[var(--text-main)]"
              }`}
            >
              {mode.label}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => {
              setVehicleType("car");
              setTotalSeats(2);
            }}
            className={`flex items-center justify-center gap-2 rounded-xl border py-2.5 text-xs font-bold ${
              vehicleType === "car" ? "border-[#0F766E] bg-[#0F766E]/10 text-[#0F766E]" : "border-[var(--border-soft)]"
            }`}
          >
            <Car className="w-4 h-4" /> Car (4-Wheeler)
          </button>
          <button
            type="button"
            onClick={() => {
              setVehicleType("bike");
              setTotalSeats(1);
            }}
            className={`flex items-center justify-center gap-2 rounded-xl border py-2.5 text-xs font-bold ${
              vehicleType === "bike" ? "border-[#0F766E] bg-[#0F766E]/10 text-[#0F766E]" : "border-[var(--border-soft)]"
            }`}
          >
            <Bike className="w-4 h-4" /> Bike (2-Wheeler)
          </button>
        </div>

        <div className="grid grid-cols-3 gap-2">
          <div>
            <label className="block text-[11px] text-[var(--text-muted)] mb-1">Vehicle</label>
            <input
              value={vehicleModel}
              onChange={(e) => setVehicleModel(e.target.value)}
              className="w-full rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)] px-2.5 py-2 text-xs outline-none"
            />
          </div>
          <div>
            <label className="block text-[11px] text-[var(--text-muted)] mb-1">Spare Seats</label>
            <input
              type="number"
              min={1}
              max={vehicleType === "bike" ? 1 : 6}
              value={totalSeats}
              onChange={(e) => setTotalSeats(Number(e.target.value))}
              className="w-full rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)] px-2.5 py-2 text-xs outline-none tabular-nums"
            />
          </div>
          <div>
            <label className="block text-[11px] text-[var(--text-muted)] mb-1">Departure</label>
            <input
              type="datetime-local"
              value={departureTime}
              onChange={(e) => setDepartureTime(e.target.value)}
              className="w-full rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)] px-2 py-2 text-[11px] outline-none"
            />
          </div>
        </div>

        {/* Smart Fuel-Split Slider */}
        <div className="rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)] p-3.5 space-y-2.5">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold">Offer Free Community Ride (₹0)</span>
            <input type="checkbox" checked={isFree} onChange={(e) => setIsFree(e.target.checked)} className="accent-[#16A34A] h-4 w-4" />
          </div>

          {!isFree ? (
            <>
              <div className="flex items-center justify-between text-xs tabular-nums">
                <span className="text-[var(--text-muted)]">Fuel-Share / Seat</span>
                <span className="font-bold text-[#0F766E]">
                  ₹{Math.min(pricePerSeatInr, maxCap)} (Cap: ₹{maxCap})
                </span>
              </div>
              <input
                type="range"
                min={10}
                max={Math.max(10, maxCap)}
                value={Math.min(pricePerSeatInr, maxCap)}
                onChange={(e) => setPricePerSeatInr(Number(e.target.value))}
                className="w-full accent-[#0F766E]"
              />
              <div className="rounded-lg bg-[#DCFCE7] dark:bg-[#16A34A]/15 px-2.5 py-1.5 text-[11px] font-semibold text-[#16A34A] tabular-nums">
                {savingsPct}% below commercial cab fare (₹{commercial})
              </div>
            </>
          ) : (
            <div className="rounded-lg bg-[#DCFCE7] dark:bg-[#16A34A]/15 px-2.5 py-1.5 text-[11px] font-semibold text-[#16A34A]">
              Free Community Ride — helping reduce congestion & CO₂
            </div>
          )}
        </div>

        <label className="flex items-center justify-between rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)] px-3 py-2.5 text-xs font-medium">
          <span className="flex items-center gap-1.5 text-[#7C3AED]">
            <Shield className="w-4 h-4" /> Women-Only Ride Filter
          </span>
          <input type="checkbox" checked={womenOnly} onChange={(e) => setWomenOnly(e.target.checked)} className="accent-[#7C3AED] h-4 w-4" />
        </label>

        <textarea
          rows={2}
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="Optional pickup landmarks or helmet notes..."
          className="w-full rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)] px-3 py-2 text-xs outline-none"
        />

        <motion.button
          whileTap={{ scale: 0.97 }}
          type="submit"
          disabled={submitting || !roadRoute}
          className="w-full rounded-xl bg-[#0F766E] hover:bg-[#0D9488] py-3 text-sm font-bold text-white transition disabled:opacity-50"
        >
          {submitting ? "Publishing..." : "Publish Street-Wise Route"}
        </motion.button>
      </form>

      {/* Live OSRM Road Preview + Turn-by-Turn */}
      <div className="lg:col-span-7 space-y-4">
        <RoadMap
          center={origin}
          driverRoadPolyline={roadRoute?.polyline}
          pickupPin={origin}
          dropoffPin={dest}
        />

        {roadRoute && (
          <div className="rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-card)] p-4 space-y-2">
            <div className="flex items-center justify-between text-xs font-bold tabular-nums">
              <span>OSRM Road Distance: {roadRoute.distanceKm} km</span>
              <span>Duration: {roadRoute.durationMin} min</span>
              <span className="text-[#16A34A]">CO₂ Prevented: {roadRoute.fareCap.co2EstimateKg} kg</span>
            </div>
            <div className="max-h-32 overflow-y-auto text-[11px] text-[var(--text-muted)] space-y-1 border-t border-[var(--border-soft)] pt-2">
              {roadRoute.steps.slice(0, 8).map((s, i) => (
                <div key={i} className="flex justify-between">
                  <span className="truncate">{i + 1}. {s.instruction}</span>
                  <span className="tabular-nums shrink-0 ml-2">{s.distanceMeters} m</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
