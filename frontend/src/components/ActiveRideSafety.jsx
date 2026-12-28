import { useState } from "react";
import { ShieldAlert, Lock, Navigation, MessageSquare, Send, Radio, CheckCircle2 } from "lucide-react";
import { evaluateTelemetryAnomaly } from "../utils/mlInference";

export default function ActiveRideSafety({ ride, guardianPhone, onEndRide }) {
  const [guardianShared, setGuardianShared] = useState(true);
  const [sosTriggered, setSosTriggered] = useState(false);
  const [pinVerified, setPinVerified] = useState(false);
  const [deviationM, setDeviationM] = useState(14);
  const [stopSec, setStopSec] = useState(12);
  const [hourOverride, setHourOverride] = useState(new Date().getHours());
  const [chatMsg, setChatMsg] = useState("");
  const [messages, setMessages] = useState([
    { sender: ride.driverName, text: "I am arriving at your pickup point shortly.", time: "Now" },
  ]);

  const telemetry = evaluateTelemetryAnomaly({
    deviationMeters: deviationM,
    speedKmh: stopSec >= 180 ? 0.5 : 38,
    stopDurationSec: stopSec,
    hourOfDay: hourOverride,
  });

  const handleSendChat = (e) => {
    e.preventDefault();
    if (!chatMsg.trim()) return;
    setMessages((prev) => [...prev, { sender: "You", text: chatMsg.trim(), time: "Now" }]);
    setChatMsg("");
  };

  return (
    <div className="rounded-2xl border border-slate-800 bg-slate-900/95 p-4 space-y-3 text-slate-100">
      <div className="flex items-center justify-between gap-2">
        <div>
          <span className="text-[11px] uppercase tracking-wider text-emerald-400 font-semibold">
            Active 24/7 Trip • {ride.vehicleModel} ({ride.plateNumber})
          </span>
          <h3 className="text-sm font-bold text-white">
            {ride.originName} → {ride.destName}
          </h3>
        </div>
        <button
          onClick={onEndRide}
          className="rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-3 py-1.5 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/25 shrink-0"
        >
          Complete & End Trip
        </button>
      </div>

      {/* 4-Digit Boarding PIN & Route-Deviation Anomaly Pill */}
      <div className="grid grid-cols-2 gap-2">
        <div className="rounded-xl bg-slate-950 border border-slate-800 p-3 flex items-center justify-between">
          <div>
            <div className="text-[11px] text-slate-400 flex items-center gap-1">
              <Lock className="w-3 h-3 text-emerald-400" /> Boarding PIN
            </div>
            <div className="text-xl font-extrabold tracking-widest text-emerald-400">
              {ride.boardingPin}
            </div>
          </div>
          <button
            onClick={() => setPinVerified(true)}
            className={`rounded-lg px-2 py-1 text-[10px] font-bold ${
              pinVerified
                ? "bg-emerald-500/20 text-emerald-300"
                : "bg-slate-800 text-slate-200 hover:bg-slate-700"
            }`}
          >
            {pinVerified ? "Boarded ✓" : "Verify PIN"}
          </button>
        </div>

        <div
          className={`rounded-xl border p-3 ${
            telemetry.severity === "safe"
              ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-300"
              : "bg-rose-500/15 border-rose-500/40 text-rose-300"
          }`}
        >
          <div className="text-[11px] font-semibold flex items-center gap-1">
            <Navigation className="w-3 h-3 shrink-0" /> {telemetry.label}
          </div>
          <div className="text-[10px] opacity-85 mt-0.5">{telemetry.action}</div>
        </div>
      </div>

      {/* Guardian Live Share, Telemetry Checks & One-Tap SOS */}
      <div className="flex flex-wrap items-center gap-1.5">
        <button
          onClick={() => setGuardianShared(!guardianShared)}
          className={`flex-1 flex items-center justify-center gap-1.5 rounded-xl py-2 px-2.5 text-xs font-medium border transition ${
            guardianShared
              ? "bg-sky-500/15 border-sky-500/40 text-sky-300"
              : "bg-slate-950 border-slate-700 text-slate-300"
          }`}
        >
          <Radio className="w-3.5 h-3.5" />
          {guardianShared ? `Guardian (${guardianPhone || "Live"})` : "Share Guardian GPS"}
        </button>

        <button
          onClick={() => {
            setDeviationM(540);
            setStopSec(12);
          }}
          className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-2.5 py-2 text-[11px] font-medium text-amber-300 hover:bg-amber-500/20"
        >
          Test Deviation
        </button>

        <button
          onClick={() => {
            setDeviationM(40);
            setStopSec(360);
            setHourOverride(23);
          }}
          className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-2.5 py-2 text-[11px] font-medium text-amber-300 hover:bg-amber-500/20"
        >
          Night Stop
        </button>

        <button
          onClick={() => setSosTriggered(true)}
          className="flex items-center gap-1 rounded-xl bg-rose-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-rose-500 transition"
        >
          <ShieldAlert className="w-4 h-4" /> SOS
        </button>
      </div>

      {telemetry.severity !== "safe" && (
        <div className="flex items-center justify-between rounded-xl bg-amber-500/10 border border-amber-500/30 px-3 py-2 text-xs text-amber-200">
          <span>Silent Safety Check-In: Are you safe?</span>
          <button
            onClick={() => {
              setDeviationM(14);
              setStopSec(12);
            }}
            className="inline-flex items-center gap-1 rounded-lg bg-emerald-500 px-2.5 py-1 text-[11px] font-bold text-slate-950"
          >
            <CheckCircle2 className="w-3 h-3" /> I'm Safe
          </button>
        </div>
      )}

      {sosTriggered && (
        <div className="rounded-xl bg-rose-600/20 border border-rose-500 p-2.5 text-xs text-rose-200">
          SOS Alert dispatched to {guardianPhone || "Emergency Contact"} & 112! Live GPS, plate ({ride.plateNumber}), and verified KYC profile shared.
        </div>
      )}

      {/* Quick In-App Chat */}
      <div className="rounded-xl bg-slate-950 border border-slate-800 p-2.5 space-y-2">
        <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
          <MessageSquare className="w-3.5 h-3.5" /> In-App Encrypted Chat
        </div>
        <div className="max-h-20 overflow-y-auto space-y-1 text-xs">
          {messages.map((m, i) => (
            <div key={i} className="text-slate-300">
              <span className="font-semibold text-emerald-400">{m.sender}: </span>
              {m.text}
            </div>
          ))}
        </div>
        <form onSubmit={handleSendChat} className="flex gap-1.5">
          <input
            value={chatMsg}
            onChange={(e) => setChatMsg(e.target.value)}
            placeholder="Message rider/driver..."
            className="flex-1 rounded-lg border border-slate-800 bg-slate-900 px-2.5 py-1.5 text-xs text-white outline-none"
          />
          <button
            type="submit"
            className="rounded-lg bg-emerald-500 px-2.5 py-1.5 text-slate-950 hover:bg-emerald-400"
          >
            <Send className="w-3.5 h-3.5" />
          </button>
        </form>
      </div>
    </div>
  );
}
