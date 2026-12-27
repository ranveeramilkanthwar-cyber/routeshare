import { useState } from "react";
import { X, Car, Bike, Shield } from "lucide-react";
import { calculateMaxFuelCapInr } from "../utils/spatial";
import { predictFuelCapGpu } from "../utils/mlInference";

export default function PublishRideModal({ open, onClose, onPublish, user }) {
  const [originName, setOriginName] = useState("Indiranagar Metro, Bengaluru");
  const [destName, setDestName] = useState("Whitefield ITPL, Bengaluru");
  const [vehicleType, setVehicleType] = useState("car");
  const [seats, setSeats] = useState(2);
  const [distanceKm, setDistanceKm] = useState(16);
  const [isFree, setIsFree] = useState(false);
  const [womenOnly, setWomenOnly] = useState(false);
  const [departureTime, setDepartureTime] = useState("In 15 mins");

  if (!open) return null;

  const cap = calculateMaxFuelCapInr({ distanceKm, vehicleType, seats });
  const gpuPredictedCap = predictFuelCapGpu({ distanceKm, vehicleType, seatsShared: seats });
  const effectiveCap = Math.min(cap.maxAllowedShareInr, gpuPredictedCap);
  const [priceInr, setPriceInr] = useState(effectiveCap);

  const handleSubmit = (e) => {
    e.preventDefault();
    onPublish({
      id: `rs-${Date.now().toString().slice(-5)}`,
      driverName: user?.name || "Verified Owner",
      driverGender: womenOnly ? "female" : "unspecified",
      verifiedKyc: true,
      selfieMatched: true,
      rating: 4.95,
      vehicleType,
      vehicleModel: vehicleType === "bike" ? "2-Wheeler Commuter" : "Hatchback / Sedan",
      plateNumber: "KA-01-RS-2026",
      originName,
      destName,
      departureTime,
      seatsAvailable: seats,
      totalSeats: seats,
      isFree,
      priceInr: isFree ? 0 : Math.min(cap.maxAllowedShareInr, Number(priceInr)),
      commercialFareInr: cap.commercialFareInr,
      womenOnly,
      distanceKm,
      boardingPin: String(Math.floor(1000 + Math.random() * 9000)),
      polyline: [
        { lat: 12.9784, lng: 77.6408 },
        { lat: 12.985, lng: 77.69 },
        { lat: 12.9698, lng: 77.75 },
      ],
    });
    onClose();
  };

  return (
    <div className="fixed inset-0 z-[1000] flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm">
      <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-slate-900 p-6 shadow-2xl">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-base font-bold text-white">Publish Your Route</h2>
          <button onClick={onClose} className="text-slate-400 hover:text-white">
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3">
          <div>
            <label className="block text-xs text-slate-400 mb-1">Origin</label>
            <input
              value={originName}
              onChange={(e) => setOriginName(e.target.value)}
              className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white outline-none"
            />
          </div>
          <div>
            <label className="block text-xs text-slate-400 mb-1">Destination</label>
            <input
              value={destName}
              onChange={(e) => setDestName(e.target.value)}
              className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white outline-none"
            />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => {
                setVehicleType("car");
                setSeats(2);
              }}
              className={`flex items-center justify-center gap-2 rounded-xl border py-2 text-xs font-semibold ${
                vehicleType === "car"
                  ? "border-emerald-500 bg-emerald-500/15 text-emerald-300"
                  : "border-slate-700 bg-slate-950 text-slate-300"
              }`}
            >
              <Car className="w-4 h-4" /> Car (4-Wheeler)
            </button>
            <button
              type="button"
              onClick={() => {
                setVehicleType("bike");
                setSeats(1);
              }}
              className={`flex items-center justify-center gap-2 rounded-xl border py-2 text-xs font-semibold ${
                vehicleType === "bike"
                  ? "border-emerald-500 bg-emerald-500/15 text-emerald-300"
                  : "border-slate-700 bg-slate-950 text-slate-300"
              }`}
            >
              <Bike className="w-4 h-4" /> Bike (2-Wheeler)
            </button>
          </div>

          <div className="grid grid-cols-3 gap-2">
            <div>
              <label className="block text-xs text-slate-400 mb-1">Distance (km)</label>
              <input
                type="number"
                min={1}
                max={300}
                value={distanceKm}
                onChange={(e) => setDistanceKm(Number(e.target.value))}
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-2.5 py-2 text-xs text-white outline-none"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">Spare Seats</label>
              <input
                type="number"
                min={1}
                max={vehicleType === "bike" ? 1 : 4}
                value={seats}
                onChange={(e) => setSeats(Number(e.target.value))}
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-2.5 py-2 text-xs text-white outline-none"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">Departure</label>
              <input
                value={departureTime}
                onChange={(e) => setDepartureTime(e.target.value)}
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-2.5 py-2 text-xs text-white outline-none"
              />
            </div>
          </div>

          <div className="rounded-xl bg-slate-950 border border-slate-800 p-3 space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-300">Offer Free Community Ride</span>
              <input
                type="checkbox"
                checked={isFree}
                onChange={(e) => setIsFree(e.target.checked)}
                className="accent-emerald-500 h-4 w-4"
              />
            </div>
            {!isFree && (
              <div>
                <div className="flex justify-between text-xs mb-1">
                  <span className="text-slate-400">Fuel Share (INR)</span>
                  <span className="text-emerald-400 font-semibold">
                    Max Cap: ₹{cap.maxAllowedShareInr} (Cab: ₹{cap.commercialFareInr})
                  </span>
                </div>
                <input
                  type="range"
                  min={10}
                  max={cap.maxAllowedShareInr}
                  value={Math.min(priceInr, cap.maxAllowedShareInr)}
                  onChange={(e) => setPriceInr(Number(e.target.value))}
                  className="w-full accent-emerald-500"
                />
                <div className="text-right text-xs font-bold text-white">
                  ₹{Math.min(priceInr, cap.maxAllowedShareInr)} / seat
                </div>
              </div>
            )}
          </div>

          <label className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-xs text-slate-300">
            <span className="flex items-center gap-1.5">
              <Shield className="w-4 h-4 text-pink-400" /> Women-Only Ride Filter
            </span>
            <input
              type="checkbox"
              checked={womenOnly}
              onChange={(e) => setWomenOnly(e.target.checked)}
              className="accent-pink-500 h-4 w-4"
            />
          </label>

          <button
            type="submit"
            className="w-full rounded-xl bg-emerald-500 py-2.5 text-sm font-semibold text-slate-950 hover:bg-emerald-400 transition"
          >
            Publish Route Now
          </button>
        </form>
      </div>
    </div>
  );
}
