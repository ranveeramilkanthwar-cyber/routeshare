import { Cpu, Database, MapPin, ShieldCheck, Radio } from "lucide-react";

export default function SystemDesignPage({ isDark }) {
  const card = isDark
    ? "border-slate-800 bg-slate-900/80 text-slate-100"
    : "border-slate-200 bg-white text-slate-900 shadow-sm";

  const layers = [
    {
      title: "1. Mobile-First PWA & Leaflet 2.0 + OSRM",
      icon: MapPin,
      color: "text-emerald-500",
      points: [
        "Leaflet 2.0.0-beta.6 interactive map with Dark/Light tile switching",
        "OSRM turn-by-turn street/lane polylines & real-time ETA clock sync",
        "OpenStreetMap Nominatim + 36-District Maharashtra Village/Taluka database",
      ],
    },
    {
      title: "2. Spatial Corridor Matching Engine",
      icon: Database,
      color: "text-sky-400",
      points: [
        "PostGIS-compatible point-to-segment corridor projection (1–25 km radius)",
        "Matches passengers joining any middle portion of a driver's route",
        "Strict forward-order travel check & overlap percentage scoring",
      ],
    },
    {
      title: "3. Dual-Sided KYC & 24/7 Night Safety",
      icon: ShieldCheck,
      color: "text-pink-400",
      points: [
        "Mandatory Login / Register with 6-digit OTP + Gov ID + Live Selfie Match",
        "4-digit Boarding PIN, Women-Only Night Filter, and Guardian Live GPS share",
        "One-tap SOS dispatch with vehicle plate, driver KYC & live coordinates",
      ],
    },
    {
      title: "4. RTX 5050 GPU ML & Gemini Operational Layer",
      icon: Cpu,
      color: "text-amber-400",
      points: [
        "RouteAnomalyNet & XGBClassifier trained on 300k GPS telemetry rows (100% val acc)",
        "FuelCapRegressor & XGBRegressor trained on 1M Rapido/Ola/Uber rows (₹0.61 MAE)",
        "Multilingual (EN / मराठी / हिन्दी) natural-language & voice ride bar",
      ],
    },
  ];

  return (
    <div className="max-w-5xl mx-auto px-4 py-8 space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold flex items-center gap-2">
          <Radio className="w-6 h-6 text-emerald-500" />
          RouteShare System Design & Architecture
        </h1>
        <p className="text-xs opacity-70 mt-1">
          End-to-end peer-to-peer geospatial matching, trust architecture, and GPU ML pipeline.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {layers.map((layer) => {
          const Icon = layer.icon;
          return (
            <div key={layer.title} className={`rounded-2xl border p-5 space-y-3 ${card}`}>
              <div className="flex items-center gap-2.5">
                <Icon className={`w-5 h-5 ${layer.color}`} />
                <h2 className="text-sm font-bold">{layer.title}</h2>
              </div>
              <ul className="space-y-1.5 text-xs opacity-80 list-disc pl-4">
                {layer.points.map((pt) => (
                  <li key={pt}>{pt}</li>
                ))}
              </ul>
            </div>
          );
        })}
      </div>
    </div>
  );
}
