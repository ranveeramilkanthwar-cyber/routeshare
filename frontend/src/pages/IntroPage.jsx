import {
  Car,
  Route,
  ShieldCheck,
  Leaf,
  Moon,
  ArrowRight,
  MapPin,
  Cpu,
  Sparkles,
  CheckCircle2,
} from "lucide-react";

export default function IntroPage({ isDark, onNavigate, onOpenAuth, onOpenPublish, user }) {
  const card = isDark
    ? "border-slate-800 bg-slate-900/75 text-slate-100"
    : "border-slate-200 bg-white text-slate-900 shadow-sm";

  return (
    <div className="max-w-[1440px] mx-auto px-4 py-8 space-y-10">
      {/* Hero Section */}
      <section
        className={`rounded-3xl border p-6 sm:p-10 relative overflow-hidden ${
          isDark
            ? "border-slate-800 bg-gradient-to-br from-slate-900 via-slate-950 to-emerald-950/30"
            : "border-slate-200 bg-gradient-to-br from-white via-slate-50 to-emerald-50"
        }`}
      >
        <div className="max-w-3xl space-y-5 relative z-10">
          <div className="inline-flex items-center gap-2 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-xs font-semibold text-emerald-500">
            <Sparkles className="w-3.5 h-3.5" /> 24/7 Peer-to-Peer Mobility • All 36 Maharashtra Districts & Interstate
          </div>

          <h1 className="text-3xl sm:text-5xl font-extrabold tracking-tight leading-tight">
            Share Empty Seats Along Your{" "}
            <span className="text-emerald-500">Exact Road Corridor</span>—Day or Night.
          </h1>

          <p className="text-sm sm:text-base opacity-75 leading-relaxed max-w-2xl">
            RouteShare connects verified private car and two-wheeler owners with commuters traveling
            along the same street, village-to-taluka road, or expressway. Rides are either{" "}
            <strong>100% Free</strong> or strictly capped at <strong>≤ 50% of Ola/Uber/Rapido fares</strong>{" "}
            under Maharashtra STA/RTA cost-sharing norms.
          </p>

          <div className="flex flex-wrap items-center gap-3 pt-2">
            <button
              onClick={() => onNavigate("intracity")}
              className="flex items-center gap-2 rounded-2xl bg-emerald-500 px-5 py-3 text-sm font-bold text-slate-950 hover:bg-emerald-400 transition shadow-lg shadow-emerald-500/20"
            >
              <Car className="w-4 h-4" /> Intracity & Village Rides <ArrowRight className="w-4 h-4" />
            </button>

            <button
              onClick={() => onNavigate("intercity")}
              className={`flex items-center gap-2 rounded-2xl border px-5 py-3 text-sm font-bold transition ${
                isDark
                  ? "border-slate-700 bg-slate-900 hover:border-emerald-500/60"
                  : "border-slate-300 bg-white hover:border-emerald-500"
              }`}
            >
              <Route className="w-4 h-4 text-sky-500" /> Intercity & Expressways
            </button>

            <button
              onClick={onOpenPublish}
              className="flex items-center gap-2 rounded-2xl border border-emerald-500/40 bg-emerald-500/10 px-5 py-3 text-sm font-semibold text-emerald-500 hover:bg-emerald-500/20 transition"
            >
              Offer Spare Seat
            </button>

            {!user?.kycVerified && (
              <button
                onClick={onOpenAuth}
                className="flex items-center gap-2 rounded-2xl border border-sky-500/40 bg-sky-500/10 px-4 py-3 text-sm font-semibold text-sky-400 hover:bg-sky-500/20 transition"
              >
                <ShieldCheck className="w-4 h-4" /> Login / Register KYC
              </button>
            )}
          </div>
        </div>
      </section>

      {/* Impact KPIs */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: "Cost Savings vs Cabs", value: "50–100%", sub: "Capped ≤ 50% STA/RTA fare", color: "text-emerald-500" },
          { label: "Maharashtra Coverage", value: "36 Districts", sub: "Talukas, Villages & Interstate", color: "text-sky-500" },
          { label: "GPU Telemetry Accuracy", value: "100%", sub: "RTX 5050 CUDA 1.3M-row trained", color: "text-amber-400" },
          { label: "Fuel-Cap Val MAE", value: "₹0.61", sub: "Benchmarked on Rapido/Ola/Uber", color: "text-pink-400" },
        ].map((kpi) => (
          <div key={kpi.label} className={`rounded-2xl border p-5 ${card}`}>
            <div className={`text-2xl sm:text-3xl font-black ${kpi.color}`}>{kpi.value}</div>
            <div className="text-xs font-bold mt-1">{kpi.label}</div>
            <div className="text-[11px] opacity-65 mt-0.5">{kpi.sub}</div>
          </div>
        ))}
      </section>

      {/* 3 Core Pillars */}
      <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className={`rounded-2xl border p-6 space-y-2.5 ${card}`}>
          <div className="h-10 w-10 rounded-xl bg-emerald-500/15 text-emerald-500 flex items-center justify-center">
            <MapPin className="w-5 h-5" />
          </div>
          <h3 className="text-base font-bold">Corridor Polyline Matching</h3>
          <p className="text-xs opacity-75 leading-relaxed">
            Instead of requiring identical start/end addresses, our spatial engine evaluates the
            entire OSRM street polyline so you can join for any middle segment along the route.
          </p>
        </div>

        <div className={`rounded-2xl border p-6 space-y-2.5 ${card}`}>
          <div className="h-10 w-10 rounded-xl bg-pink-500/15 text-pink-400 flex items-center justify-center">
            <Moon className="w-5 h-5" />
          </div>
          <h3 className="text-base font-bold">24/7 Night Safety & Dual KYC</h3>
          <p className="text-xs opacity-75 leading-relaxed">
            Mandatory OTP + Gov ID + Live Selfie Match for both drivers and riders, 4-digit
            Boarding PIN, Women-Only night filter, Guardian GPS share, and one-tap SOS.
          </p>
        </div>

        <div className={`rounded-2xl border p-6 space-y-2.5 ${card}`}>
          <div className="h-10 w-10 rounded-xl bg-sky-500/15 text-sky-400 flex items-center justify-center">
            <Cpu className="w-5 h-5" />
          </div>
          <h3 className="text-base font-bold">GPU-Trained Intelligence</h3>
          <p className="text-xs opacity-75 leading-relaxed">
            Powered by RTX 5050 CUDA models trained on 1.3M+ Maharashtra GPS & fare records for
            route-deviation anomaly detection, natural-language ride parsing, and fair fuel caps.
          </p>
        </div>
      </section>

      {/* Quick Corridor Shortcuts */}
      <section className={`rounded-2xl border p-6 ${card}`}>
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
          <div>
            <h2 className="text-base font-bold">Popular Maharashtra & Interstate Corridors</h2>
            <p className="text-xs opacity-65">Jump directly into live Leaflet map matching</p>
          </div>
          <button
            onClick={() => onNavigate("fares")}
            className="text-xs font-semibold text-emerald-500 hover:underline flex items-center gap-1"
          >
            <Leaf className="w-3.5 h-3.5" /> Open Fare & CO₂ Calculator →
          </button>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 text-xs">
          {[
            { title: "Pune ↔ Mumbai Expressway", tag: "Intercity • 148 km", page: "intercity" },
            { title: "Chh. Sambhajinagar ↔ Nagpur (Samruddhi)", tag: "Expressway • 468 km", page: "intercity" },
            { title: "Hinjewadi Phase 2 ↔ Kharadi IT Park", tag: "Pune Intracity • 24 km", page: "intracity" },
            { title: "Andheri West ↔ BKC Mumbai", tag: "Mumbai Intracity • 11 km", page: "intracity" },
            { title: "Nashik Road ↔ Igatpuri", tag: "Village–Taluka • 44 km", page: "intracity" },
            { title: "Kolhapur ↔ Panaji, Goa", tag: "Interstate • 205 km", page: "intercity" },
          ].map((c) => (
            <button
              key={c.title}
              onClick={() => onNavigate(c.page)}
              className={`flex items-center justify-between rounded-xl border p-3 text-left hover:border-emerald-500/60 transition ${
                isDark ? "border-slate-800 bg-slate-950/70" : "border-slate-200 bg-slate-50"
              }`}
            >
              <div>
                <div className="font-semibold">{c.title}</div>
                <div className="text-[11px] opacity-65">{c.tag}</div>
              </div>
              <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}
