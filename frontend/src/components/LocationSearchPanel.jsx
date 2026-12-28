import { useEffect, useState } from "react";
import { MapPin, Star, Search, SlidersHorizontal } from "lucide-react";
import { MAHARASHTRA_PLACES } from "../data/maharashtraGeo";

export default function LocationSearchPanel({
  t,
  isDark,
  pickupLabel,
  dropoffLabel,
  corridorKm,
  onCorridorKmChange,
  onSelectPickup,
  onSelectDropoff,
  savedPrefs,
  onSavePref,
}) {
  const [pQuery, setPQuery] = useState(pickupLabel || "");
  const [dQuery, setDQuery] = useState(dropoffLabel || "");

  useEffect(() => {
    setPQuery(pickupLabel || "");
  }, [pickupLabel]);

  useEffect(() => {
    setDQuery(dropoffLabel || "");
  }, [dropoffLabel]);
  const [activeField, setActiveField] = useState(null); // 'pickup' | 'dropoff'
  const [remoteResults, setRemoteResults] = useState([]);

  const activeQuery = activeField === "pickup" ? pQuery : activeField === "dropoff" ? dQuery : "";
  const localMatches = activeQuery.trim()
    ? MAHARASHTRA_PLACES.filter(
        (p) =>
          p.name.toLowerCase().includes(activeQuery.toLowerCase()) ||
          p.district.toLowerCase().includes(activeQuery.toLowerCase())
      ).slice(0, 6)
    : [];

  const handleNominatimSearch = async (q) => {
    if (!q || q.trim().length < 3) return;
    try {
      const url = `https://nominatim.openstreetmap.org/search?format=json&countrycodes=in&limit=4&q=${encodeURIComponent(
        q + ", Maharashtra, India"
      )}`;
      const res = await fetch(url);
      if (!res.ok) return;
      const data = await res.json();
      setRemoteResults(
        data.map((item) => ({
          name: item.display_name.split(",").slice(0, 2).join(", "),
          district: "OSM Live",
          type: "Village/Road",
          lat: Number(item.lat),
          lng: Number(item.lon),
        }))
      );
    } catch {
      // Offline / rate-limit fallback silently ignored
    }
  };

  const handlePick = (place) => {
    if (activeField === "pickup") {
      setPQuery(place.name);
      onSelectPickup({ lat: place.lat, lng: place.lng, name: place.name });
    } else {
      setDQuery(place.name);
      onSelectDropoff({ lat: place.lat, lng: place.lng, name: place.name });
    }
    setActiveField(null);
    setRemoteResults([]);
  };

  const cardBg = isDark
    ? "bg-slate-900 border-slate-800 text-slate-100"
    : "bg-white border-slate-200 text-slate-900";
  const inputBg = isDark
    ? "bg-slate-950 border-slate-800 text-white"
    : "bg-slate-50 border-slate-300 text-slate-900";

  return (
    <div className={`rounded-2xl border p-3 space-y-2.5 shadow-sm ${cardBg}`}>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 relative">
        <div>
          <label className="block text-[11px] font-medium opacity-70 mb-1">
            {t.pickupLabel}
          </label>
          <div className={`flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 ${inputBg}`}>
            <MapPin className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
            <input
              value={pQuery}
              onFocus={() => setActiveField("pickup")}
              onChange={(e) => {
                setPQuery(e.target.value);
                setActiveField("pickup");
                handleNominatimSearch(e.target.value);
              }}
              placeholder="Village, Taluka, District..."
              className="w-full bg-transparent text-xs outline-none"
            />
          </div>
        </div>

        <div>
          <label className="block text-[11px] font-medium opacity-70 mb-1">
            {t.dropoffLabel}
          </label>
          <div className={`flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 ${inputBg}`}>
            <Search className="w-3.5 h-3.5 text-rose-500 shrink-0" />
            <input
              value={dQuery}
              onFocus={() => setActiveField("dropoff")}
              onChange={(e) => {
                setDQuery(e.target.value);
                setActiveField("dropoff");
                handleNominatimSearch(e.target.value);
              }}
              placeholder="Pune, Mumbai, Nashik, Goa..."
              className="w-full bg-transparent text-xs outline-none"
            />
          </div>
        </div>

        {activeField && (localMatches.length > 0 || remoteResults.length > 0) && (
          <div
            className={`absolute left-0 right-0 top-full mt-1 z-[900] rounded-xl border shadow-xl max-h-48 overflow-y-auto ${cardBg}`}
          >
            {[...localMatches, ...remoteResults].map((place, i) => (
              <button
                key={`${place.name}-${i}`}
                type="button"
                onClick={() => handlePick(place)}
                className="w-full text-left px-3 py-2 text-xs hover:bg-emerald-500/15 flex items-center justify-between border-b border-slate-800/30 last:border-none"
              >
                <span className="font-medium truncate">{place.name}</span>
                <span className="text-[10px] opacity-65 shrink-0 ml-2">
                  {place.district} • {place.type}
                </span>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Saved Preference Locations + Corridor Radius */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] opacity-65 flex items-center gap-1">
            <Star className="w-3 h-3 text-amber-400" /> {t.savedPlaces}:
          </span>
          {savedPrefs.map((pref) => (
            <button
              key={pref.label}
              type="button"
              onClick={() => {
                setDQuery(pref.name);
                onSelectDropoff({ lat: pref.lat, lng: pref.lng, name: pref.name });
              }}
              className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[11px] font-medium text-emerald-400 hover:bg-emerald-500/20"
            >
              {pref.label}: {pref.short}
            </button>
          ))}
          <button
            type="button"
            onClick={() => onSavePref(dQuery)}
            className="rounded-lg border border-slate-600/50 px-2 py-0.5 text-[10px] opacity-75 hover:opacity-100"
          >
            + Save Route
          </button>
        </div>

        <div className="flex items-center gap-2 text-[11px]">
          <SlidersHorizontal className="w-3 h-3 opacity-65" />
          <span className="opacity-70">{t.corridorKm}:</span>
          <input
            type="range"
            min={1}
            max={25}
            value={corridorKm}
            onChange={(e) => onCorridorKmChange(Number(e.target.value))}
            className="w-16 accent-emerald-500"
          />
          <span className="font-semibold text-emerald-400">{corridorKm} km</span>
        </div>
      </div>
    </div>
  );
}
