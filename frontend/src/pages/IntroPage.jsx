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

export default function IntroPage({ t, isDark, onNavigate, onOpenAuth, onOpenPublish, user }) {
  const card = isDark
    ? "border-slate-800 bg-slate-900/75 text-slate-100"
    : "border-slate-200 bg-white text-slate-900 shadow-sm";

  return (
    <div className="max-w-[1440px] mx-auto px-4 py-8 space-y-10">
      <section
        className={`rounded-3xl border p-6 sm:p-10 relative overflow-hidden ${
          isDark
            ? "border-slate-800 bg-gradient-to-br from-slate-900 via-slate-950 to-emerald-950/30"
            : "border-slate-200 bg-gradient-to-br from-white via-slate-50 to-emerald-50"
        }`}
      >
        <div className="max-w-3xl space-y-5 relative z-10">
          <div className="inline-flex items-center gap-2 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-xs font-semibold text-emerald-500">
            <Sparkles className="w-3.5 h-3.5" /> {t.heroBadge}
          </div>

          <h1 className="text-3xl sm:text-5xl font-extrabold tracking-tight leading-tight">
            {t.heroTitle1}
            <span className="text-emerald-500">{t.heroTitleHighlight}</span>
            {t.heroTitle2}
          </h1>

          <p className="text-sm sm:text-base opacity-75 leading-relaxed max-w-2xl">
            {t.heroDesc}
          </p>

          <div className="flex flex-wrap items-center gap-3 pt-2">
            <button
              onClick={() => onNavigate("intracity")}
              className="flex items-center gap-2 rounded-2xl bg-emerald-500 px-5 py-3 text-sm font-bold text-slate-950 hover:bg-emerald-400 transition shadow-lg shadow-emerald-500/20"
            >
              <Car className="w-4 h-4" /> {t.ctaIntracity} <ArrowRight className="w-4 h-4" />
            </button>

            <button
              onClick={() => onNavigate("intercity")}
              className={`flex items-center gap-2 rounded-2xl border px-5 py-3 text-sm font-bold transition ${
                isDark
                  ? "border-slate-700 bg-slate-900 hover:border-emerald-500/60"
                  : "border-slate-300 bg-white hover:border-emerald-500"
              }`}
            >
              <Route className="w-4 h-4 text-sky-500" /> {t.ctaIntercity}
            </button>

            <button
              onClick={onOpenPublish}
              className="flex items-center gap-2 rounded-2xl border border-emerald-500/40 bg-emerald-500/10 px-5 py-3 text-sm font-semibold text-emerald-500 hover:bg-emerald-500/20 transition"
            >
              {t.ctaOfferSeat}
            </button>

            {!user?.kycVerified && (
              <button
                onClick={onOpenAuth}
                className="flex items-center gap-2 rounded-2xl border border-sky-500/40 bg-sky-500/10 px-4 py-3 text-sm font-semibold text-sky-400 hover:bg-sky-500/20 transition"
              >
                <ShieldCheck className="w-4 h-4" /> {t.ctaKyc}
              </button>
            )}
          </div>
        </div>
      </section>

      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: t.kpiSavingsTitle, value: "50–100%", sub: t.kpiSavingsSub, color: "text-emerald-500" },
          { label: t.kpiCoverageTitle, value: t.kpiCoverageVal, sub: t.kpiCoverageSub, color: "text-sky-500" },
          { label: t.kpiGpuTitle, value: "100%", sub: t.kpiGpuSub, color: "text-amber-400" },
          { label: t.kpiMaeTitle, value: "₹0.56", sub: t.kpiMaeSub, color: "text-pink-400" },
        ].map((kpi) => (
          <div key={kpi.label} className={`rounded-2xl border p-5 ${card}`}>
            <div className={`text-2xl sm:text-3xl font-black ${kpi.color}`}>{kpi.value}</div>
            <div className="text-xs font-bold mt-1">{kpi.label}</div>
            <div className="text-[11px] opacity-65 mt-0.5">{kpi.sub}</div>
          </div>
        ))}
      </section>

      <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className={`rounded-2xl border p-6 space-y-2.5 ${card}`}>
          <div className="h-10 w-10 rounded-xl bg-emerald-500/15 text-emerald-500 flex items-center justify-center">
            <MapPin className="w-5 h-5" />
          </div>
          <h3 className="text-base font-bold">{t.pillar1Title}</h3>
          <p className="text-xs opacity-75 leading-relaxed">{t.pillar1Desc}</p>
        </div>

        <div className={`rounded-2xl border p-6 space-y-2.5 ${card}`}>
          <div className="h-10 w-10 rounded-xl bg-pink-500/15 text-pink-400 flex items-center justify-center">
            <Moon className="w-5 h-5" />
          </div>
          <h3 className="text-base font-bold">{t.pillar2Title}</h3>
          <p className="text-xs opacity-75 leading-relaxed">{t.pillar2Desc}</p>
        </div>

        <div className={`rounded-2xl border p-6 space-y-2.5 ${card}`}>
          <div className="h-10 w-10 rounded-xl bg-sky-500/15 text-sky-400 flex items-center justify-center">
            <Cpu className="w-5 h-5" />
          </div>
          <h3 className="text-base font-bold">{t.pillar3Title}</h3>
          <p className="text-xs opacity-75 leading-relaxed">{t.pillar3Desc}</p>
        </div>
      </section>

      <section className={`rounded-2xl border p-6 backdrop-blur-md ${card}`}>
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
          <div>
            <h2 className="text-base font-bold">{t.popularCorridorsTitle}</h2>
            <p className="text-xs opacity-65">{t.popularCorridorsSub}</p>
          </div>
        </div>
        <div className="flex gap-3 overflow-x-auto snap-x snap-mandatory pb-2 no-scrollbar">
          {[
            { title: "Pune ↔ Mumbai Expressway", tag: "Intercity • 148 km", page: "intercity" },
            { title: "Pune ↔ Shirdi Sai Baba Temple", tag: "Temple • 186 km", page: "intercity" },
            { title: "Nashik ↔ Trimbakeshwar Jyotirlinga", tag: "Temple • 34 km", page: "intracity" },
            { title: "Chh. Sambhajinagar ↔ Nagpur", tag: "Samruddhi • 468 km", page: "intercity" },
            { title: "Hinjewadi ↔ Kharadi IT Park", tag: "Pune Intracity • 24 km", page: "intracity" },
            { title: "Andheri West ↔ BKC Mumbai", tag: "Mumbai • 11 km", page: "intracity" },
            { title: "Kolhapur ↔ Panaji, Goa", tag: "Interstate • 205 km", page: "intercity" },
          ].map((c) => (
            <button
              key={c.title}
              onClick={() => onNavigate(c.page)}
              className={`min-w-[240px] snap-start flex items-center justify-between rounded-2xl border p-3.5 text-left hover:border-emerald-500/60 hover:-translate-y-0.5 transition ${
                isDark ? "border-slate-800 bg-slate-950/75" : "border-slate-200 bg-slate-50"
              }`}
            >
              <div>
                <div className="text-xs font-bold">{c.title}</div>
                <div className="text-[11px] opacity-65 mt-0.5">{c.tag}</div>
              </div>
              <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0 ml-2" />
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}
