"use client";
import { useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { useParams } from "next/navigation";
import { io, type Socket } from "socket.io-client";
import { Copy, MessageSquare, Navigation, Play, Send, ShieldAlert, Star } from "lucide-react";
import { matchAndSliceRoadCorridor, type LatLng, type RideBooking, type SafetyEvent } from "@routeshare/shared";
import { api, SOCKET_URL } from "@/lib/api";
import { useAppStore } from "@/store/useAppStore";
import PinOtpPad from "@/components/PinOtpPad";

const RoadMap = dynamic(() => import("@/components/RoadMap"), { ssr: false });

export default function LiveTripCockpitPage() {
  const params = useParams<{ bookingId: string }>();
  const { user, showToast } = useAppStore();

  const [booking, setBooking] = useState<RideBooking | null>(null);
  const [messages, setMessages] = useState<Array<{ id: string; senderName: string; body: string }>>([]);
  const [safetyEvents, setSafetyEvents] = useState<SafetyEvent[]>([]);
  const [chatText, setChatText] = useState("");
  const [liveGps, setLiveGps] = useState<LatLng | null>(null);
  const [deviationM, setDeviationM] = useState(0);
  const [anomalyStatus, setAnomalyStatus] = useState("normal");
  const [simRunning, setSimRunning] = useState(false);
  const [checkinAlert, setCheckinAlert] = useState<string | null>(null);
  const [sosPayload, setSosPayload] = useState<{ guardianUrl: string | null } | null>(null);
  const [rating, setRating] = useState(5);
  const [reviewSubmitted, setReviewSubmitted] = useState(false);

  const socketRef = useRef<Socket | null>(null);
  const simTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    api.bookings
      .getById(params.bookingId)
      .then((res) => {
        setBooking(res.booking);
        setMessages(res.messages);
        setSafetyEvents(res.safetyEvents);
        const startCoord = res.booking.ride?.routePolyline.coordinates[0];
        if (startCoord) setLiveGps({ lat: startCoord[1], lng: startCoord[0] });
      })
      .catch((err) => showToast(err instanceof Error ? err.message : "Could not load trip"));
  }, [params.bookingId]);

  useEffect(() => {
    if (!booking) return;
    const socket = io(SOCKET_URL);
    socketRef.current = socket;

    const join = () => socket.emit("ride:join", { rideId: booking.rideId, guardianToken: booking.guardianShareToken });
    socket.on("connect", join);
    if (socket.connected) join();

    socket.on("location:update", (p: { lat: number; lng: number; deviationMeters: number; anomalyStatus: string }) => {
      setLiveGps({ lat: p.lat, lng: p.lng });
      setDeviationM(p.deviationMeters);
      setAnomalyStatus(p.anomalyStatus);
    });
    socket.on("chat:message", (msg: { id: string; senderName: string; body: string }) => {
      setMessages((prev) => [...prev, msg]);
    });
    socket.on("safety:alert", (ev: SafetyEvent & { message?: string }) => {
      setSafetyEvents((prev) => [ev, ...prev]);
      if (ev.eventType === "route_deviation" || ev.eventType === "prolonged_stop") {
        setCheckinAlert(ev.message || "Unexpected route anomaly detected — are you safe?");
      }
    });
    socket.on("sos:triggered", (payload: { guardianUrl: string | null }) => {
      setSosPayload(payload);
    });

    return () => {
      if (simTimerRef.current) clearInterval(simTimerRef.current);
      socket.disconnect();
    };
  }, [booking?.id]);

  // Road-following GPS simulation strictly stepping along OSRM street coordinates
  const toggleRoadSimulation = () => {
    if (!booking?.ride?.routePolyline.coordinates.length) return;
    if (simRunning && simTimerRef.current) {
      clearInterval(simTimerRef.current);
      setSimRunning(false);
      return;
    }
    const coords = booking.ride.routePolyline.coordinates;
    let idx = 0;
    setSimRunning(true);
    simTimerRef.current = setInterval(() => {
      const [lng, lat] = coords[idx % coords.length];
      socketRef.current?.emit("location:update", {
        rideId: booking.rideId,
        bookingId: booking.id,
        lat,
        lng,
        speedKmh: 38,
        stopDurationSec: 0,
      });
      idx += Math.max(1, Math.floor(coords.length / 25));
      if (idx >= coords.length) idx = 0;
    }, 1000);
  };

  const simulateDeviation = () => {
    if (!booking || !liveGps) return;
    socketRef.current?.emit("location:update", {
      rideId: booking.rideId,
      bookingId: booking.id,
      lat: liveGps.lat + 0.006, // ~650m off OSRM road line
      lng: liveGps.lng + 0.006,
      speedKmh: 42,
      stopDurationSec: 0,
    });
  };

  const handleTriggerSos = async () => {
    if (!booking) return;
    const pos = liveGps || booking.pickup;
    try {
      const res = await api.safety.sos({
        rideId: booking.rideId,
        bookingId: booking.id,
        lat: pos.lat,
        lng: pos.lng,
        reason: "One-tap passenger/driver SOS alert",
      });
      setSosPayload(res);
      showToast("SOS Broadcasted to Guardian & Emergency Links!");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "SOS failed");
    }
  };

  const sendChat = (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatText.trim() || !booking) return;
    socketRef.current?.emit("chat:message", {
      rideId: booking.rideId,
      senderId: user?.id || booking.passengerId,
      senderName: user?.fullName || "Commuter",
      body: chatText.trim(),
    });
    setChatText("");
  };

  if (!booking) {
    return <div className="max-w-5xl mx-auto p-6 text-sm text-[var(--text-muted)]">Loading live cockpit...</div>;
  }

  const guardianLink = typeof window !== "undefined" ? `${window.location.origin}/track/${booking.guardianShareToken}` : `/track/${booking.guardianShareToken}`;

  return (
    <div className="max-w-7xl mx-auto px-4 py-6 grid grid-cols-1 lg:grid-cols-12 gap-6 relative">
      <div className="lg:col-span-5 space-y-4">
        <div className="rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-card)] p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <div className="flex items-center gap-2 text-[11px] font-bold uppercase text-[#0F766E]">
                <span>Live Trip Cockpit</span>
                {booking.ride?.tripType && (
                  <span className="rounded-full bg-[#0F766E]/12 px-2 py-0.5 text-[10px] capitalize">
                    {booking.ride.tripType}
                  </span>
                )}
              </div>
              <h1 className="text-sm font-extrabold">{booking.pickupName} → {booking.dropoffName}</h1>
              {booking.ride && (
                <div className="text-[11px] text-[var(--text-muted)] tabular-nums mt-0.5">
                  OSRM Route: {booking.ride.distanceKm.toFixed(1)} km total • Shared segment:{" "}
                  {matchAndSliceRoadCorridor(booking.ride.routePolyline, booking.pickup, booking.dropoff, 10000).sharedRouteRoadKm ||
                    booking.ride.distanceKm}{" "}
                  km
                </div>
              )}
            </div>
            <span className={`rounded-full px-2.5 py-1 text-[11px] font-bold shrink-0 ${anomalyStatus === "normal" ? "bg-[#DCFCE7] text-[#16A34A]" : "bg-[#DC2626]/15 text-[#DC2626]"}`}>
              {anomalyStatus === "normal" ? "On Road • Normal" : `Deviation (+${deviationM}m)`}
            </span>
          </div>

          <PinOtpPad
            expectedPin={booking.boardingPin}
            verified={booking.pinVerified}
            onVerify={async (pin) => {
              try {
                const res = await api.bookings.verifyPin(booking.id, pin);
                setBooking(res.booking);
                showToast("Boarding PIN verified!");
                return true;
              } catch {
                return false;
              }
            }}
          />

          {/* Road-Following GPS Sim & Deviation Test */}
          <div className="grid grid-cols-2 gap-2">
            <button
              onClick={toggleRoadSimulation}
              className="flex items-center justify-center gap-1.5 rounded-xl bg-[#0F766E] hover:bg-[#0D9488] py-2 text-xs font-semibold text-white"
            >
              <Play className="w-3.5 h-3.5" /> {simRunning ? "Stop GPS Sim" : "Simulate Road GPS"}
            </button>
            <button
              onClick={simulateDeviation}
              className="flex items-center justify-center gap-1.5 rounded-xl border border-amber-500/40 bg-amber-500/10 py-2 text-xs font-semibold text-amber-600 dark:text-amber-300"
            >
              <Navigation className="w-3.5 h-3.5" /> Test Deviation
            </button>
          </div>

          {/* Guardian Share Link */}
          <div className="flex items-center justify-between rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)] px-3 py-2 text-xs">
            <span className="truncate mr-2 text-[var(--text-muted)]">Guardian: /track/{booking.guardianShareToken.slice(0, 10)}...</span>
            <button
              onClick={() => {
                navigator.clipboard?.writeText(guardianLink);
                showToast("Guardian live tracking URL copied!");
              }}
              className="flex items-center gap-1 font-semibold text-[#0F766E] shrink-0"
            >
              <Copy className="w-3.5 h-3.5" /> Copy Link
            </button>
          </div>

          {checkinAlert && (
            <div className="rounded-xl border border-amber-500 bg-amber-500/10 p-3 text-xs space-y-2">
              <div className="font-bold text-amber-600 dark:text-amber-300">{checkinAlert}</div>
              <div className="flex gap-2">
                <button
                  onClick={() => {
                    socketRef.current?.emit("safety:checkin_response", { rideId: booking.rideId, bookingId: booking.id, safe: true, lat: liveGps?.lat, lng: liveGps?.lng });
                    setCheckinAlert(null);
                    setAnomalyStatus("normal");
                  }}
                  className="rounded-lg bg-[#16A34A] px-3 py-1 text-white font-semibold"
                >
                  I&apos;m Safe
                </button>
                <button onClick={handleTriggerSos} className="rounded-lg bg-[#DC2626] px-3 py-1 text-white font-semibold">
                  Trigger SOS
                </button>
              </div>
            </div>
          )}

          {sosPayload && (
            <div className="rounded-xl border border-[#DC2626] bg-[#DC2626]/15 p-3 text-xs text-[#DC2626] space-y-1">
              <div className="font-bold">SOS ACTIVE — Guardian & Emergency Links Dispatched</div>
              <div className="flex gap-3 font-semibold underline">
                <a href="tel:112">Call 112 Police</a>
                <a href="tel:1091">Women Helpline 1091</a>
              </div>
            </div>
          )}
        </div>

        {/* Socket.io Real-Time Chat */}
        <div className="rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-card)] p-4 space-y-2">
          <div className="flex items-center gap-1.5 text-xs font-bold">
            <MessageSquare className="w-4 h-4 text-[#0F766E]" /> Real-Time Ride Chat
          </div>
          <div className="h-32 overflow-y-auto space-y-1.5 text-xs bg-[var(--bg-canvas)] rounded-xl p-2.5 border border-[var(--border-soft)]">
            {messages.length === 0 ? (
              <div className="text-[var(--text-muted)]">No messages yet. Coordinate pickup here.</div>
            ) : (
              messages.map((m) => (
                <div key={m.id}>
                  <strong className="text-[#0F766E]">{m.senderName}: </strong>
                  <span>{m.body}</span>
                </div>
              ))
            )}
          </div>
          <form onSubmit={sendChat} className="flex gap-2">
            <input
              value={chatText}
              onChange={(e) => setChatText(e.target.value)}
              placeholder="Send message..."
              className="flex-1 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)] px-3 py-2 text-xs outline-none"
            />
            <button type="submit" className="rounded-xl bg-[#0F766E] px-3 text-white">
              <Send className="w-4 h-4" />
            </button>
          </form>
        </div>

        {/* Post-Ride Trust Review */}
        {!reviewSubmitted && booking.ride && (
          <div className="rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-card)] p-4 flex items-center justify-between text-xs">
            <div className="flex items-center gap-1">
              <span className="font-semibold mr-2">Trust Rating:</span>
              {[1, 2, 3, 4, 5].map((n) => (
                <button key={n} onClick={() => setRating(n)}>
                  <Star className={`w-4 h-4 ${n <= rating ? "text-amber-400 fill-amber-400" : "text-slate-400"}`} />
                </button>
              ))}
            </div>
            <button
              onClick={async () => {
                await api.bookings.updateStatus(booking.id, "completed");
                await api.reviews.create({ rideId: booking.rideId, revieweeId: booking.ride!.driverId, rating, tags: ["Safe", "On Time"], comment: "Smooth trip" });
                setReviewSubmitted(true);
                showToast("Trip completed & AI Trust Summary saved!");
              }}
              className="rounded-xl bg-[#16A34A] px-3 py-1.5 font-semibold text-white"
            >
              Complete & Rate
            </button>
          </div>
        )}
      </div>

      {/* Live Map */}
      <div className="lg:col-span-7 space-y-3">
        <RoadMap
          center={liveGps || booking.pickup}
          driverRoadPolyline={booking.ride?.routePolyline}
          pickupPin={booking.pickup}
          dropoffPin={booking.dropoff}
          liveGps={liveGps}
        />
        {safetyEvents.length > 0 && (
          <div className="rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-card)] p-3 text-xs space-y-1">
            <div className="font-bold">Telemetry Audit Log</div>
            {safetyEvents.slice(0, 3).map((ev) => (
              <div key={ev.id} className="text-[var(--text-muted)]">
                [{ev.severity.toUpperCase()}] {ev.eventType} at {ev.lat.toFixed(4)}, {ev.lng.toFixed(4)}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Floating One-Tap SOS Shield */}
      <button
        onClick={handleTriggerSos}
        className="fixed bottom-20 md:bottom-6 right-6 z-[1100] flex items-center gap-2 rounded-full bg-[#DC2626] hover:bg-red-700 px-5 py-3.5 text-sm font-black text-white shadow-2xl shadow-red-600/40"
      >
        <ShieldAlert className="w-5 h-5" /> SOS
      </button>
    </div>
  );
}
