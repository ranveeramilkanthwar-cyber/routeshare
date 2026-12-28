"use client";
import { useEffect, useState } from "react";
import { LocateFixed, MapPin, Search, X } from "lucide-react";
import type { LatLng } from "@routeshare/shared";
import { api } from "@/lib/api";

const QUICK_PLACES = [
  { name: "Shivajinagar / Pune Center", lat: 18.5204, lng: 73.8567 },
  { name: "Hinjewadi Phase 2, Pune", lat: 18.5913, lng: 73.7389 },
  { name: "Kharadi EON IT Park, Pune", lat: 18.5515, lng: 73.9498 },
  { name: "Swargate Bus Stand, Pune", lat: 18.5018, lng: 73.8636 },
  { name: "Baner Balewadi, Pune", lat: 18.559, lng: 73.7868 },
  { name: "Viman Nagar, Pune", lat: 18.5679, lng: 73.9143 },
  { name: "Kothrud Bus Stand, Pune", lat: 18.5074, lng: 73.8077 },
  { name: "Andheri West, Mumbai", lat: 19.1363, lng: 72.8277 },
  { name: "Dadar East TT, Mumbai", lat: 19.0178, lng: 72.8478 },
  { name: "Panvel, Navi Mumbai", lat: 18.9894, lng: 73.1175 },
  { name: "Nashik CBS, Nashik", lat: 19.9975, lng: 73.7898 },
  { name: "Satara Bus Stand", lat: 17.6805, lng: 74.0183 },
];

export interface PlaceOption extends LatLng {
  name: string;
}

interface Props {
  label: string;
  placeholder: string;
  value: string;
  icon?: "pickup" | "dropoff";
  allowGps?: boolean;
  clearable?: boolean;
  onSelect: (place: PlaceOption) => void;
  onClear?: () => void;
  onGpsError?: (msg: string) => void;
}

export default function PlaceAutocomplete({
  label,
  placeholder,
  value,
  icon = "pickup",
  allowGps = false,
  clearable = false,
  onSelect,
  onClear,
  onGpsError,
}: Props) {
  const [query, setQuery] = useState(value);
  const [open, setOpen] = useState(false);
  const [remote, setRemote] = useState<PlaceOption[]>([]);

  useEffect(() => {
    setQuery(value);
  }, [value]);

  const localMatches = query.trim()
    ? QUICK_PLACES.filter((p) => p.name.toLowerCase().includes(query.toLowerCase())).slice(0, 5)
    : QUICK_PLACES.slice(0, 5);

  const handleChange = async (val: string) => {
    setQuery(val);
    setOpen(true);
    if (!val.trim() && onClear) {
      onClear();
    }
    if (val.trim().length >= 3) {
      try {
        const res = await api.geo.search(val);
        setRemote(res.places || []);
      } catch {
        setRemote([]);
      }
    } else {
      setRemote([]);
    }
  };

  const handleGps = () => {
    if (!navigator.geolocation) {
      onGpsError?.("Geolocation unavailable — using Pune City Center");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const loc = {
          name: "My Current GPS Location",
          lat: Number(pos.coords.latitude.toFixed(5)),
          lng: Number(pos.coords.longitude.toFixed(5)),
        };
        setQuery(loc.name);
        onSelect(loc);
        setOpen(false);
      },
      () => {
        onGpsError?.("Location permission denied — defaulted to Shivajinagar / Pune Center");
      },
      { enableHighAccuracy: true, timeout: 5000 }
    );
  };

  const choices = remote.length > 0 ? remote : localMatches;

  return (
    <div className="relative">
      <label className="block text-[11px] font-medium text-[var(--text-muted)] mb-1">{label}</label>
      <div className="flex items-center gap-2 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)] px-3 py-2 focus-within:border-[#0F766E]">
        {icon === "pickup" ? (
          <MapPin className="w-4 h-4 text-[#0F766E] shrink-0" />
        ) : (
          <Search className="w-4 h-4 text-[#DC2626] shrink-0" />
        )}
        <input
          value={query}
          onFocus={() => setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 180)}
          onChange={(e) => handleChange(e.target.value)}
          placeholder={placeholder}
          className="w-full bg-transparent text-xs sm:text-sm outline-none"
        />
        {clearable && query && (
          <button
            type="button"
            onClick={() => {
              setQuery("");
              setRemote([]);
              onClear?.();
            }}
            title="Clear destination"
            className="text-[var(--text-muted)] hover:text-[var(--text-main)] p-1 rounded-lg"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
        {allowGps && (
          <button
            type="button"
            onClick={handleGps}
            title="Use My Current GPS Location"
            className="text-[#0F766E] hover:opacity-80 p-1 rounded-lg"
          >
            <LocateFixed className="w-4 h-4" />
          </button>
        )}
      </div>

      {open && choices.length > 0 && (
        <div className="absolute left-0 right-0 top-full mt-1 z-[800] rounded-xl border border-[var(--border-soft)] bg-[var(--bg-card)] shadow-xl max-h-48 overflow-y-auto">
          {choices.map((p, idx) => (
            <button
              key={`${p.name}-${idx}`}
              type="button"
              onMouseDown={() => {
                setQuery(p.name);
                onSelect(p);
                setOpen(false);
              }}
              className="w-full text-left px-3 py-2 text-xs hover:bg-[#0F766E]/10 border-b border-[var(--border-soft)] last:border-none"
            >
              {p.name}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
