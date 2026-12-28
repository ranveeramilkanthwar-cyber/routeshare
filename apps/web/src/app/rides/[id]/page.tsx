"use client";
import { Suspense, useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { motion } from "framer-motion";
import { ShieldCheck, Star, UserCheck } from "lucide-react";
import { matchAndSliceRoadCorridor, type GeoJsonLineString, type RideRecord, type StreetRouteResult } from "@routeshare/shared";
import { api } from "@/lib/api";
import { useAppStore } from "@/store/useAppStore";

const RoadMap = dynamic(() => import("@/components/RoadMap"), { ssr: false });

function RideDetailContent() {
  const params = useParams<{ id: string }>();
  const search = useSearchParams();
  const router = useRouter();
  const { user, setAuthOpen, showToast } = useAppStore();

  const [ride, setRide] = useState<RideRecord | null>(null);
  const [walkPoly, setWalkPoly] = useState<GeoJsonLineString | null>(null);
  const [bookingBusy, setBookingBusy] = useState(false);

  const pLat = Number(search.get("pLat"));
  const pLng = Number(search.get("pLng"));
  const dLat = Number(search.get("dLat"));
  const dLng = Number(search.get("dLng"));
  const hasSearch = !Number.isNaN(pLat) && !Number.isNaN(pLng) && !Number.isNaN(dLat) && !Number.isNaN(dLng) && pLat !== 0;

  useEffect(() => {
    api.rides
      .getById(params.id)
      .then((res) => setRide(res.ride))
      .catch((err) => showToast(err instanceof Error ? err.message : "Failed to load ride"));
  }, [params.id]);

  const pickup = hasSearch ? { lat: pLat, lng: pLng } : ride?.origin;
  const dropoff = hasSearch ? { lat: dLat, lng: dLng } : ride?.dest;

  const corridor =
    ride && pickup && dropoff
      ? matchAndSliceRoadCorridor(ride.routePolyline, pickup, dropoff, 10000)
      : null;

  useEffect(() => {
    if (!ride || !pickup || !corridor?.snappedPickup) return;
    if (corridor.pickupDistMeters < 40) return;
    api.geo
      .route({ origin: pickup, destination: corridor.snappedPickup, profile: "foot" })
      .then((res: StreetRouteResult) => setWalkPoly(res.polyline))
      .catch(() => {});
  }, [ride?.id, corridor?.pickupDistMeters]);

  const handleBook = async () => {
    if (!ride || !pickup || !dropoff) return;
    if (!user) {
      setAuthOpen(true);
      showToast("Sign in to confirm your seat and receive your 4-digit Boarding PIN");
      return;
    }
    setBookingBusy(true);
    try {
      const res = await api.bookings.create({
        rideId: ride.id,
        pickupName: search.get("pName") || ride.originName,
        dropoffName: search.get("dName") || ride.destName,
        pickup,
        dropoff,
        seatsBooked: 1,
      });
      showToast(`Seat confirmed! Boarding PIN: ${res.booking.boardingPin}`);
      router.push(`/trips/${res.booking.id}`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Booking failed");
    } finally {
      setBookingBusy(false);
    }
  };

  if (!ride) {
    return <div className="max-w-5xl mx-auto p-6 text-sm text-[var(--text-muted)]">Loading ride corridor...</div>;
  }

  return (
    <div className="max-w-7xl mx-auto px-4 py-6 grid grid-cols-1 lg:grid-cols-12 gap-6">
      <div className="lg:col-span-5 space-y-4">
        <div className="rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-card)] p-5 space-y-4">
          <div className="flex items-start justify-between">
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-lg font-extrabold">{ride.driver?.fullName || "Verified Owner"}</h1>
                <span className="inline-flex items-center gap-1 rounded-full bg-[#DCFCE7] px-2.5 py-0.5 text-[11px] font-bold text-[#16A34A]">
                  <ShieldCheck className="w-3.5 h-3.5" /> Verified KYC
                </span>
              </div>
              <div className="text-xs text-[var(--text-muted)] mt-1 flex items-center gap-2 tabular-nums">
                <Star className="w-3.5 h-3.5 text-amber-400 fill-amber-400" /> {ride.driver?.trustScore || 4.9} •{" "}
                {ride.vehicleModel} ({ride.vehicleType})
              </div>
            </div>
            <div className="text-right tabular-nums">
              <div className="text-2xl font-black text-[#0F766E]">
                {ride.isFree ? "FREE" : `₹${ride.pricePerSeatInr}`}
              </div>
              <div className="text-[11px] text-[var(--text-muted)]">≤50% fuel cap</div>
            </div>
          </div>

          <div className="rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)] p-3.5 text-xs space-y-1.5">
            <div><strong className="text-[#0F766E]">Driver Start:</strong> {ride.originName}</div>
            <div><strong className="text-[#DC2626]">Driver End:</strong> {ride.destName}</div>
            {corridor?.matched && (
              <div className="pt-1 border-t border-[var(--border-soft)] text-[#16A34A] font-semibold tabular-nums">
                Corridor Match: {corridor.matchPercent}% overlap • Walk to road: {corridor.pickupDistMeters} m
              </div>
            )}
          </div>

          {ride.notes && <p className="text-xs text-[var(--text-muted)]">{ride.notes}</p>}

          <motion.button
            whileTap={{ scale: 0.97 }}
            onClick={handleBook}
            disabled={bookingBusy || ride.availableSeats < 1}
            className="w-full rounded-xl bg-[#0F766E] hover:bg-[#0D9488] py-3 text-sm font-bold text-white flex items-center justify-center gap-2 disabled:opacity-50"
          >
            <UserCheck className="w-4 h-4" />
            {bookingBusy ? "Confirming..." : `Request Seat (${ride.availableSeats} left)`}
          </motion.button>
        </div>
      </div>

      <div className="lg:col-span-7">
        <RoadMap
          center={pickup || ride.origin}
          driverRoadPolyline={ride.routePolyline}
          sharedSegmentPolyline={corridor?.sharedSegmentPolyline}
          walkingPolyline={walkPoly}
          pickupPin={pickup}
          dropoffPin={dropoff}
        />
      </div>
    </div>
  );
}

export default function RideDetailPage() {
  return (
    <Suspense fallback={<div className="max-w-5xl mx-auto p-6 text-sm text-[var(--text-muted)]">Loading ride corridor...</div>}>
      <RideDetailContent />
    </Suspense>
  );
}
