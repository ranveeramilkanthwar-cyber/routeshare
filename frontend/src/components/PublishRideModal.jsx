import { useEffect, useState } from "react";
import { X, Car, Bike, Shield } from "lucide-react";
import { calculateMaxFuelCapInr, fetchOsrmRoute } from "../utils/spatial";
import { resolvePlaceFromText } from "../utils/mlInference";
import { predictFuelCapGpu } from "../utils/mlInference";

export default function PublishRideModal({ open, onClose, onPublish, user, currentPickup, currentDropoff }) {
  const [originName, setOriginName] = useState(currentPickup?.name || "");
  const [destName, setDestName] = useState(currentDropoff?.name || "");
  const [vehicleType, setVehicleType] = useState("car");
  const [seats, setSeats] = useState(2);
  const [distanceKm, setDistanceKm] = useState(24);
  const [isFree, setIsFree] = useState(false);
  const [womenOnly, setWomenOnly] = useState(false);
  const [departureTime, setDepartureTime] = useState("In 15 mins");
  const [priceInr, setPriceInr] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (open) {
      if (currentPickup?.name) setOriginName(currentPickup.name);
      if (currentDropoff?.name) setDestName(currentDropoff.name);
    }
  }, [open, currentPickup, currentDropoff]);

  const cap = calculateMaxFuelCapInr({ distanceKm, vehicleType, seats });
  const gpuPredictedCap = predictFuelCapGpu({ distanceKm, vehicleType, seatsShared: seats });
  const effectiveCap = Math.min(cap.maxAllowedShareInr, gpuPredictedCap);
  const activePrice = priceInr === null ? effectiveCap : Math.min(effectiveCap, Math.max(10, priceInr));

  if (!open) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!originName.trim() || !destName.trim()) return;
    setSubmitting(true);

    const origPlace = resolvePlaceFromText(originName) || currentPickup || { lat: 18.5308, lng: 73.8475 };
    const destPlace = resolvePlaceFromText(destName) || currentDropoff || { lat: 18.5913, lng: 73.7389 };

    let routePoly = [
      { lat: origPlace.lat, lng: origPlace.lng },
      { lat: destPlace.lat, lng: destPlace.lng },
    ];
    let finalDist = distanceKm;
    try {
      const osrm = await fetchOsrmRoute(origPlace, destPlace);
      if (osrm?.polyline?.length >= 2) {
        routePoly = osrm.polyline;
        finalDist = osrm.distanceKm;
      }
    } catch {}

    setSubmitting(false);
    onPublish({
      id: `rs-${Date.now().toString().slice(-5)}`,
      isUserPublished: true,
      driverName: user?.name || "Verified Owner",
      driverGender: womenOnly ? "female" : "unspecified",
      verifiedKyc: true,
      selfieMatched: true,
      rating: 4.98,
      vehicleType,
      vehicleModel: vehicleType === "bike" ? "2-Wheeler Commuter" : "Private Sedan / EV",
      plateNumber: "MH-12-RS-2026",
      originName: originName.trim(),
      destName: destName.trim(),
      departureTime,
      seatsAvailable: seats,
      totalSeats: seats,
      isFree,
      priceInr: isFree ? 0 : activePrice,
      commercialFareInr: cap.commercialFareInr,
      womenOnly,
      distanceKm: finalDist,
      boardingPin: String(Math.floor(1000 + Math.random() * 9000)),
      polyline: routePoly,
    });
    onClose();
  };

  return (
    <div className="fixed inset-0 z-[1100] flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm">
      <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-slate-900 p-6 shadow-2xl text-slate-100">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-base font-bold text-white">Publish Your Route</h2>
          <button onClick={onClose} className="text-slate-400 hover:text-white">
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3">
          <div>
            <label className="block text-xs text-slate-400 mb-1">Origin (Village / Taluka / City)</label>
            <input
              required
              value={originName}
              onChange={(e) => setOriginName(e.target.value)}
              placeholder="e.g. Shivajinagar, Pune or Nashik"
              className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white outline-none"
            />
          </div>
          <div>
            <label className="block text-xs text-slate-400 mb-1">Destination</label>
            <input
              required
              value={destName}
              onChange={(e) => setDestName(e.target.value)}
              placeholder="e.g. Shirdi, Mumbai BKC, Baramati"
              className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white outline-none"
            />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => {
                setVehicleType("car");
                setSeats(2);
                setPriceInr(null);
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
                setPriceInr(null);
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
                max={600}
                value={distanceKm}
                onChange={(e) => {
                  setDistanceKm(Number(e.target.value));
                  setPriceInr(null);
                }}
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
                onChange={(e) => {
                  setSeats(Number(e.target.value));
                  setPriceInr(null);
                }}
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
              <span className="text-slate-300">Offer Free Community Ride (₹0)</span>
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
                    Max Cap: ₹{effectiveCap} (Cab: ₹{cap.commercialFareInr})
                  </span>
                </div>
                <input
                  type="range"
                  min={10}
                  max={Math.max(10, effectiveCap)}
                  value={activePrice}
                  onChange={(e) => setPriceInr(Number(e.target.value))}
                  className="w-full accent-emerald-500"
                />
                <div className="text-right text-xs font-bold text-white">
                  ₹{activePrice} / seat (≤ 50% cap enforced)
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
            disabled={submitting}
            className="w-full rounded-xl bg-emerald-500 py-2.5 text-sm font-semibold text-slate-950 hover:bg-emerald-400 transition disabled:opacity-60"
          >
            {submitting ? "Computing OSRM Route..." : "Publish Route Now"}
          </button>
        </form>
      </div>
    </div>
  );
}
