import { useEffect, useState } from "react";
import { MapPin, Search, SlidersHorizontal, Star, Mic, Sparkles } from "lucide-react";
import { MAHARASHTRA_PLACES } from "../data/maharashtraGeo";
import { resolvePlaceFromText } from "../utils/mlInference";
import { haversineMeters } from "../utils/spatial";

export default function LocationSearchPanel({
  t,
  mode, // 'intracity' | 'intercity'
  isDark,
  userLocation,
  pickupLabel,
  dropoffLabel,
  corridorKm,
  onCorridorKmChange,
  onSelectPickup,
  onSelectDropoff,
  savedPrefs,
  onSavePref,
  onNlCommand,
  onVoiceInput,
}) {
  const [pQuery, setPQuery] = useState(pickupLabel || "");
  const [dQuery, setDQuery] = useState(dropoffLabel || "");
  const [aiQuery, setAiQuery] = useState("");
  const [activeField, setActiveField] = useState(null);
  const [remoteResults, setRemoteResults] = useState([]);
  const [showPrefs, setShowPrefs] = useState(false);

  useEffect(() => {
    setPQuery(pickupLabel || "");
  }, [pickupLabel, mode]);

  useEffect(() => {
    setDQuery(dropoffLabel || "");
  }, [dropoffLabel, mode]);

  const activeQuery = activeField === "pickup" ? pQuery : activeField === "dropoff" ? dQuery : "";

  // Mode-aware local suggestions:
  // - "intercity" (Inside City): local neighborhoods near userLocation
  // - "intracity" (City <-> Taluka/City): regional cities & talukas
  const localMatches = activeQuery.trim()
    ? MAHARASHTRA_PLACES.filter(
        (p) =>
          p.name.toLowerCase().includes(activeQuery.toLowerCase()) ||
          p.district.toLowerCase().includes(activeQuery.toLowerCase())
      )
        .filter((p) =>
          mode === "intracity"
            ? p.type === "City" || p.type === "Metro" || p.type === "District HQ" || p.type === "Taluka" || p.type === "Interstate"
            : true
        )
        .sort((a, b) => {
          if (!userLocation) return 0;
          const da = haversineMeters(userLocation, a);
          const db = haversineMeters(userLocation, b);
          return mode === "intercity" ? da - db : 0;
        })
        .slice(0, 6)
    : [];

  const handleNominatimSearch = async (q) => {
    if (!q || q.trim().length < 3) return;
    try {
      const bias =
        mode === "intercity" && userLocation
          ? `&viewbox=${userLocation.lng - 0.35},${userLocation.lat + 0.35},${userLocation.lng + 0.35},${userLocation.lat - 0.35}`
          : "";
      const suffix = mode === "intercity" ? ", Maharashtra, India" : " city, Maharashtra, India";
      const url = `https://nominatim.openstreetmap.org/search?format=json&countrycodes=in&limit=4${bias}&q=${encodeURIComponent(
        q + suffix
      )}`;
      const res = await fetch(url);
      if (!res.ok) return;
      const data = await res.json();
      setRemoteResults(
        data.map((item) => ({
          name: item.display_name.split(",").slice(0, 2).join(", "),
          district: mode === "intercity" ? "Inside City" : "City/Taluka",
          type: mode === "intercity" ? "Local Area" : "City",
          lat: Number(item.lat),
          lng: Number(item.lon),
        }))
      );
    } catch {}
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

  const handleKeyDown = async (e, field) => {
    if (e.key !== "Enter") return;
    e.preventDefault();
    const q = field === "pickup" ? pQuery : dQuery;
    const local = resolvePlaceFromText(q);
    if (local) {
      handlePick(local);
      return;
    }
    if (remoteResults.length > 0) {
      handlePick(remoteResults[0]);
      return;
    }
    if (q.trim().length >= 3) {
      try {
        const url = `https://nominatim.openstreetmap.org/search?format=json&countrycodes=in&limit=1&q=${encodeURIComponent(
          q + ", Maharashtra, India"
        )}`;
        const res = await fetch(url);
        const data = await res.json();
        if (data?.[0]) {
          handlePick({
            name: data[0].display_name.split(",").slice(0, 2).join(", "),
            lat: Number(data[0].lat),
            lng: Number(data[0].lon),
          });
        }
      } catch {}
    }
  };

  const cardBg = isDark
    ? "bg-slate-900/60 border-slate-800/80 text-slate-100"
    : "bg-white/90 border-slate-200 text-slate-900";
  const inputBg = isDark
    ? "bg-slate-950/70 border-slate-800 text-white"
    : "bg-slate-50 border-slate-200 text-slate-900";

  return (
    <div className={`rounded-2xl border p-4 space-y-3 backdrop-blur-md ${cardBg}`}>
      <div className="space-y-2.5 relative">
        <div className={`flex items-center gap-2.5 rounded-xl border px-3 py-2.5 ${inputBg}`}>
          <MapPin className="w-4 h-4 text-emerald-500 shrink-0" />
          <input
            value={pQuery}
            onFocus={() => setActiveField("pickup")}
            onChange={(e) => {
              setPQuery(e.target.value);
              setActiveField("pickup");
              handleNominatimSearch(e.target.value);
            }}
            onKeyDown={(e) => handleKeyDown(e, "pickup")}
            placeholder={mode === "intercity" ? t.pickupLabelInter : t.pickupLabelIntra}
            className="w-full bg-transparent text-xs sm:text-sm outline-none"
          />
        </div>

        <div className={`flex items-center gap-2.5 rounded-xl border px-3 py-2.5 ${inputBg}`}>
          <Search className="w-4 h-4 text-rose-400 shrink-0" />
          <input
            value={dQuery}
            onFocus={() => setActiveField("dropoff")}
            onChange={(e) => {
              setDQuery(e.target.value);
              setActiveField("dropoff");
              handleNominatimSearch(e.target.value);
            }}
            onKeyDown={(e) => handleKeyDown(e, "dropoff")}
            placeholder={mode === "intercity" ? t.dropoffLabelInter : t.dropoffLabelIntra}
            className="w-full bg-transparent text-xs sm:text-sm outline-none"
          />
        </div>

        {activeField && (localMatches.length > 0 || remoteResults.length > 0) && (
          <div
            className={`absolute left-0 right-0 top-full mt-1.5 z-[900] rounded-xl border shadow-xl max-h-48 overflow-y-auto ${cardBg}`}
          >
            {[...localMatches, ...remoteResults].map((place, i) => (
              <button
                key={`${place.name}-${i}`}
                type="button"
                onClick={() => handlePick(place)}
                className="w-full text-left px-3.5 py-2.5 text-xs hover:bg-emerald-500/15 flex items-center justify-between border-b border-slate-700/20 last:border-none"
              >
                <span className="font-medium truncate">{place.name}</span>
                <span className="text-[10px] opacity-60 shrink-0 ml-2">{place.district}</span>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Compact AI Natural-Language & Voice Ride Bar */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (aiQuery.trim() && onNlCommand) onNlCommand(aiQuery.trim());
        }}
        className={`flex items-center gap-2 rounded-xl border px-3 py-1.5 ${inputBg}`}
      >
        <Sparkles className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
        <input
          value={aiQuery}
          onChange={(e) => setAiQuery(e.target.value)}
          placeholder={t.nlPlaceholder}
          className="w-full bg-transparent text-[11px] outline-none"
        />
        <button
          type="button"
          onClick={() => onVoiceInput && onVoiceInput((txt) => setAiQuery(txt))}
          title="Voice"
          className="p-1 rounded-lg opacity-70 hover:opacity-100"
        >
          <Mic className="w-3.5 h-3.5" />
        </button>
      </form>

      <div className="flex items-center justify-between pt-1">
        <button
          type="button"
          onClick={() => setShowPrefs(!showPrefs)}
          className="flex items-center gap-1.5 text-[11px] opacity-70 hover:opacity-100 transition"
        >
          <SlidersHorizontal className="w-3.5 h-3.5" />
          {showPrefs ? t.hidePrefs : t.showPrefs}
        </button>
        <span className="text-[11px] opacity-65">
          {t.corridorKm}: {corridorKm} {t.kmUnit}
        </span>
      </div>

      {showPrefs && (
        <div className="pt-2 border-t border-slate-700/25 space-y-2.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <Star className="w-3.5 h-3.5 text-amber-400" />
            {savedPrefs.map((pref) => (
              <button
                key={pref.label}
                type="button"
                onClick={() => {
                  setDQuery(pref.name);
                  onSelectDropoff({ lat: pref.lat, lng: pref.lng, name: pref.name });
                }}
                className="rounded-lg border border-emerald-500/25 bg-emerald-500/10 px-2.5 py-1 text-[11px] font-medium text-emerald-400 hover:bg-emerald-500/20"
              >
                {pref.label}: {pref.short}
              </button>
            ))}
            <button
              type="button"
              onClick={() => onSavePref(dQuery)}
              className="rounded-lg border border-slate-600/40 px-2 py-1 text-[11px] opacity-75 hover:opacity-100"
            >
              {t.saveBtn}
            </button>
          </div>

          <div className="flex items-center gap-3 text-[11px]">
            <span className="opacity-70">{t.corridorKm}:</span>
            <input
              type="range"
              min={1}
              max={25}
              value={corridorKm}
              onChange={(e) => onCorridorKmChange(Number(e.target.value))}
              className="flex-1 accent-emerald-500"
            />
            <span className="font-semibold text-emerald-400">
              {corridorKm} {t.kmUnit}
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
