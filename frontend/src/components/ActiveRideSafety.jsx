import { useState } from "react";
import { ShieldAlert, Lock, Navigation, MessageSquare, Send, Radio } from "lucide-react";
import { evaluateTelemetryAnomaly } from "../utils/mlInference";

export default function ActiveRideSafety({ ride, onSimulateDeviation, onEndRide }) {
  const [guardianShared, setGuardianShared] = useState(true);
  const [sosTriggered, setSosTriggered] = useState(false);
  const [deviationM, setDeviationM] = useState(14);
  const [stopSec, setStopSec] = useState(12);
  const [chatMsg, setChatMsg] = useState("");
  const [messages, setMessages] = useState([
    { sender: ride.driverName, text: "I am 2 mins away from your pickup pin.", time: "Now" },
  ]);

  const telemetry = evaluateTelemetryAnomaly({
    deviationMeters: deviationM,
    speedKmh: stopSec > 180 ? 1.0 : 38,
    stopDurationSec: stopSec,
  });

  const handleSendChat = (e) => {
    e.preventDefault();
    if (!chatMsg.trim()) return;
    setMessages((prev) => [...prev, { sender: "You", text: chatMsg.trim(), time: "Now" }]);
    setChatMsg("");
  };

  return (
    <div className="rounded-2xl border border-slate-800 bg-slate-900/95 p-4 space-y-3">
      <div className="flex items-center justify-between">
        <div>
          <span className="text-[11px] uppercase tracking-wider text-emerald-400 font-semibold">
            Active 24/7 Trip • {ride.vehicleModel}
          </span>
          <h3 className="text-sm font-bold text-white">
            {ride.originName} → {ride.destName}
          </h3>
        </div>
        <button
          onClick={onEndRide}
          className="rounded-lg border border-slate-700 px-2.5 py-1 text-xs text-slate-300 hover:bg-slate-800"
        >
          End Trip
        </button>
      </div>

      {/* 4-Digit Boarding PIN & Anomaly Pill */}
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
        </div>

        <div
          className={`rounded-xl border p-3 ${
            telemetry.severity === "safe"
              ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-300"
              : "bg-rose-500/15 border-rose-500/40 text-rose-300"
          }`}
        >
          <div className="text-[11px] font-semibold flex items-center gap-1">
            <Navigation className="w-3 h-3" /> {telemetry.label}
          </div>
          <div className="text-[11px] opacity-85 mt-0.5">{telemetry.action}</div>
        </div>
      </div>

      {/* Guardian Live Share & SOS */}
      <div className="flex items-center gap-2">
        <button
          onClick={() => setGuardianShared(!guardianShared)}
          className={`flex-1 flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-medium border transition ${
            guardianShared
              ? "bg-sky-500/15 border-sky-500/40 text-sky-300"
              : "bg-slate-950 border-slate-700 text-slate-300"
          }`}
        >
          <Radio className="w-3.5 h-3.5" />
          {guardianShared ? "Guardian GPS Live" : "Share with Guardian"}
        </button>

        <button
          onClick={() => {
            setDeviationM(520);
            if (onSimulateDeviation) onSimulateDeviation();
          }}
          className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-2.5 py-2 text-[11px] font-medium text-amber-300 hover:bg-amber-500/20"
        >
          Test Anomaly
        </button>

        <button
          onClick={() => setSosTriggered(true)}
          className="flex items-center gap-1 rounded-xl bg-rose-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-rose-500 transition"
        >
          <ShieldAlert className="w-4 h-4" /> SOS
        </button>
      </div>

      {sosTriggered && (
        <div className="rounded-xl bg-rose-600/20 border border-rose-500 p-2.5 text-xs text-rose-200">
          SOS Alert dispatched! Live GPS, vehicle plate ({ride.plateNumber}), and driver KYC shared with emergency contacts & local helpline.
        </div>
      )}

      {/* Quick In-App Chat */}
      <div className="rounded-xl bg-slate-950 border border-slate-800 p-2.5 space-y-2">
        <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
          <MessageSquare className="w-3.5 h-3.5" /> In-App Ride Chat
        </div>
        <div className="max-h-24 overflow-y-auto space-y-1 text-xs">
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
            placeholder="Message driver..."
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
