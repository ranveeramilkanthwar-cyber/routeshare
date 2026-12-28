"use client";
import { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { useParams } from "next/navigation";
import { io } from "socket.io-client";
import { Radio, ShieldAlert, ShieldCheck } from "lucide-react";
import type { LatLng, RideBooking, SafetyEvent } from "@routeshare/shared";
import { api, SOCKET_URL } from "@/lib/api";

const RoadMap = dynamic(() => import("@/components/RoadMap"), { ssr: false });

export default function GuardianTrackPage() {
  const params = useParams<{ token: string }>();
  const [booking, setBooking] = useState<RideBooking | null>(null);
  const [events, setEvents] = useState<SafetyEvent[]>([]);
  const [liveGps, setLiveGps] = useState<LatLng | null>(null);
  const [statusLabel, setStatusLabel] = useState("On Road • Nominal");
  const [sosActive, setSosActive] = useState(false);

  useEffect(() => {
    api.safety
      .guardianTrack(params.token)
      .then((res) => {
        setBooking(res.booking);
        setEvents(res.safetyEvents);
        const start = res.booking.ride?.routePolyline.coordinates[0];
        if (start) setLiveGps({ lat: start[1], lng: start[0] });
        if (res.safetyEvents.some((e) => e.eventType === "sos")) setSosActive(true);
      })
      .catch(() => {});
  }, [params.token]);

  useEffect(() => {
    if (!booking) return;
    const socket = io(SOCKET_URL);
    socket.on("connect", () => socket.emit("ride:join", { rideId: booking.rideId, guardianToken: params.token }));
    socket.on("location:update", (p: { lat: number; lng: number; anomalyStatus: string; deviationMeters: number }) => {
      setLiveGps({ lat: p.lat, lng: p.lng });
      setStatusLabel(p.anomalyStatus === "normal" ? "On Road • Nominal" : `Alert: ${p.anomalyStatus} (+${p.deviationMeters}m)`);
    });
    socket.on("sos:triggered", () => {
      setSosActive(true);
      setStatusLabel("CRITICAL: SOS TRIGGERED");
    });
    return () => {
      socket.disconnect();
    };
  }, [booking?.id, params.token]);

  if (!booking) {
    return <div className="max-w-3xl mx-auto p-6 text-sm text-[var(--text-muted)]">Loading live guardian feed...</div>;
  }

  return (
    <div className="max-w-5xl mx-auto px-4 py-6 space-y-4">
      <div className="rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-card)] p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 text-xs font-bold text-[#0F766E]">
            <Radio className="w-4 h-4" /> Public Guardian Live Tracking
          </div>
          <h1 className="text-base font-extrabold mt-0.5">
            {booking.pickupName} → {booking.dropoffName}
          </h1>
          <p className="text-xs text-[var(--text-muted)]">
            Vehicle: {booking.ride?.vehicleModel} ({booking.ride?.vehicleType}) • Driver: {booking.ride?.driver?.fullName}
          </p>
        </div>

        <span
          className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold ${
            sosActive ? "bg-[#DC2626] text-white" : "bg-[#DCFCE7] text-[#16A34A]"
          }`}
        >
          {sosActive ? <ShieldAlert className="w-4 h-4" /> : <ShieldCheck className="w-4 h-4" />}
          {statusLabel}
        </span>
      </div>

      <RoadMap
        center={liveGps || booking.pickup}
        driverRoadPolyline={booking.ride?.routePolyline}
        pickupPin={booking.pickup}
        dropoffPin={booking.dropoff}
        liveGps={liveGps}
      />

      {events.length > 0 && (
        <div className="rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-card)] p-4 text-xs space-y-1">
          <div className="font-bold">Safety Events</div>
          {events.map((e) => (
            <div key={e.id} className="text-[var(--text-muted)]">
              {e.createdAt} — <strong>{e.eventType}</strong> ({e.severity})
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
