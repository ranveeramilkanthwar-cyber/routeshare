"use client";
import { useEffect, useState } from "react";
import { LocateFixed, MapPin, Search } from "lucide-react";
import type { LatLng } from "@routeshare/shared";
import { api } from "@/lib/api";

const QUICK_PLACES = [
  { name: "Hinjewadi Phase 2, Pune", lat: 18.5913, lng: 73.7389 },
  { name: "Kharadi EON IT Park, Pune", lat: 18.5515, lng: 73.9498 },
  { name: "Shivajinagar, Pune", lat: 18.5308, lng: 73.8475 },
  { name: "Baner Balewadi, Pune", lat: 18.559, lng: 73.7868 },
  { name: "Viman Nagar, Pune", lat: 18.5679, lng: 73.9143 },
  { name: "Andheri West, Mumbai", lat: 19.1363, lng: 72.8277 },
  { name: "Bandra Kurla Complex (BKC), Mumbai", lat: 19.0653, lng: 72.8682 },
  { name: "Panvel, Navi Mumbai", lat: 18.9894, lng: 73.1175 },
  { name: "Nashik Road, Nashik", lat: 19.9571, lng: 73.8407 },
  { name: "Sitabuldi, Nagpur", lat: 21.1458, lng: 79.0882 },
];

interface PlaceOption extends LatLng {
  name: string;
}

interface Props {
  label: string;
  placeholder: string;
  value: string;
  icon?: "pickup" | "dropoff";
  allowGps?: boolean;
  onSelect: (place: PlaceOption) => void;
}

export default function PlaceAutocomplete({
  label,
  placeholder,
  value,
  icon = "pickup",
  allowGps = false,
  onSelect,
}: Props) {
  const [query, setQuery] = useState(value);
  const [open, setOpen] = useState(false);
  const [remote, setRemote] = useState<PlaceOption[]>([]);

  useEffect(() => {
    setQuery(value);
  }, [value]);

  const localMatches = query.trim()
    ? QUICK_PLACES.filter((p) => p.name.toLowerCase().includes(query.toLowerCase())).slice(0, 4)
    : QUICK_PLACES.slice(0, 4);

  const handleChange = async (val: string) => {
    setQuery(val);
    setOpen(true);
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
    if (!navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const loc = { name: "My Live GPS Location", lat: pos.coords.latitude, lng: pos.coords.longitude };
        setQuery(loc.name);
        onSelect(loc);
        setOpen(false);
      },
      () => {},
      { enableHighAccuracy: true, timeout: 5000 }
    );
  };

  const choices = remote.length > 0 ? remote : localMatches;

  return (
    <div className="relative">
      <label className="block text-[11px] font-medium text-[var(--text-muted)] mb-1">{label}</label>
      <div className="flex items-center gap-2 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)] px-3 py-2.5 focus-within:border-[#0F766E]">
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
