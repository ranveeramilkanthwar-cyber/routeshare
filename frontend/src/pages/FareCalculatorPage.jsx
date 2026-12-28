import { useState } from "react";
import { Calculator, Car, Bike, Leaf, ShieldCheck } from "lucide-react";
import { calculateMaxFuelCapInr } from "../utils/spatial";
import { predictFuelCapGpu } from "../utils/mlInference";

export default function FareCalculatorPage({ isDark }) {
  const [distanceKm, setDistanceKm] = useState(25);
  const [vehicleType, setVehicleType] = useState("car");
  const [seats, setSeats] = useState(2);
  const [hourOfDay, setHourOfDay] = useState(22);

  const cap = calculateMaxFuelCapInr({ distanceKm, vehicleType, seats });
  const gpuCap = predictFuelCapGpu({
    distanceKm,
    vehicleType,
    hourOfDay,
    trafficFactor: (hourOfDay >= 8 && hourOfDay <= 11) || (hourOfDay >= 17 && hourOfDay <= 21) ? 1.38 : 1.12,
    seatsShared: seats,
  });
  const recommendedCap = Math.min(cap.maxAllowedShareInr, gpuCap);
  const savingsPct = Math.round((1 - recommendedCap / Math.max(1, cap.commercialFareInr)) * 100);
  const co2SavedKg = Number((distanceKm * (vehicleType === "car" ? 0.19 : 0.08)).toFixed(2));

  const card = isDark
    ? "border-slate-800 bg-slate-900/80 text-slate-100"
    : "border-slate-200 bg-white text-slate-900 shadow-sm";

  return (
    <div className="max-w-4xl mx-auto px-4 py-8 space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold flex items-center gap-2">
          <Calculator className="w-6 h-6 text-emerald-500" />
          Maharashtra STA/RTA Fuel-Share Cap Estimator
        </h1>
        <p className="text-xs opacity-70 mt-1">
          Benchmarked against official Maharashtra Bike Taxi (Rapido/Uber Moto) & Cab (Ola/Uber)
          tariffs using our RTX 5050 GPU-trained FuelCapRegressor.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className={`rounded-2xl border p-6 space-y-4 ${card}`}>
          <div className="grid grid-cols-2 gap-2">
            <button
              onClick={() => {
                setVehicleType("car");
                setSeats(2);
              }}
              className={`flex items-center justify-center gap-2 rounded-xl border py-2.5 text-xs font-semibold ${
                vehicleType === "car"
                  ? "border-emerald-500 bg-emerald-500/15 text-emerald-500"
                  : "border-slate-700/40 opacity-70"
              }`}
            >
              <Car className="w-4 h-4" /> Car (4-Wheeler)
            </button>
            <button
              onClick={() => {
                setVehicleType("bike");
                setSeats(1);
              }}
              className={`flex items-center justify-center gap-2 rounded-xl border py-2.5 text-xs font-semibold ${
                vehicleType === "bike"
                  ? "border-emerald-500 bg-emerald-500/15 text-emerald-500"
                  : "border-slate-700/40 opacity-70"
              }`}
            >
              <Bike className="w-4 h-4" /> Bike (2-Wheeler)
            </button>
          </div>

          <div>
            <div className="flex justify-between text-xs mb-1">
              <span>Trip Distance</span>
              <strong className="text-emerald-500">{distanceKm} km</strong>
            </div>
            <input
              type="range"
              min={2}
              max={480}
              value={distanceKm}
              onChange={(e) => setDistanceKm(Number(e.target.value))}
              className="w-full accent-emerald-500"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs opacity-70 mb-1">Seats Shared</label>
              <input
                type="number"
                min={1}
                max={vehicleType === "bike" ? 1 : 4}
                value={seats}
                onChange={(e) => setSeats(Math.max(1, Number(e.target.value)))}
                className={`w-full rounded-xl border px-3 py-2 text-sm outline-none ${
                  isDark ? "border-slate-700 bg-slate-950" : "border-slate-300 bg-slate-50"
                }`}
              />
            </div>
            <div>
              <label className="block text-xs opacity-70 mb-1">Departure Hour (0–23)</label>
              <input
                type="number"
                min={0}
                max={23}
                value={hourOfDay}
                onChange={(e) => setHourOfDay(Math.min(23, Math.max(0, Number(e.target.value))))}
                className={`w-full rounded-xl border px-3 py-2 text-sm outline-none ${
                  isDark ? "border-slate-700 bg-slate-950" : "border-slate-300 bg-slate-50"
                }`}
              />
            </div>
          </div>
        </div>

        <div className={`rounded-2xl border p-6 space-y-4 ${card}`}>
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-emerald-500">
              Max Legal Fuel Share / Seat
            </span>
            <span className="rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-xs font-bold text-emerald-500">
              Save {savingsPct}%
            </span>
          </div>

          <div className="text-4xl font-black text-emerald-500">₹{recommendedCap}</div>

          <div className="space-y-2 text-xs border-t border-slate-700/30 pt-3">
            <div className="flex justify-between">
              <span className="opacity-70">Ola / Uber / Rapido Commercial Benchmark</span>
              <span className="font-semibold line-through opacity-75">₹{cap.commercialFareInr}</span>
            </div>
            <div className="flex justify-between">
              <span className="opacity-70">GPU Neural Cap Prediction</span>
              <span className="font-semibold">₹{gpuCap}</span>
            </div>
            <div className="flex justify-between">
              <span className="opacity-70 flex items-center gap-1">
                <Leaf className="w-3.5 h-3.5 text-emerald-500" /> Tailpipe CO₂ Prevented
              </span>
              <span className="font-semibold text-emerald-500">{co2SavedKg} kg</span>
            </div>
          </div>

          <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/30 p-3 text-[11px] flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-emerald-500 shrink-0" />
            <span>
              Strictly non-commercial: owners may also offer seats at <strong>₹0 (Free)</strong>.
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
