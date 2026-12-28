import { useState } from "react";
import {
  ShieldCheck,
  Plus,
  Leaf,
  Moon,
  Sun,
  UserCheck,
  Globe,
  Menu,
  X,
  Compass,
  Car,
  Route,
  Calculator,
  Cpu,
  User,
  LogOut,
} from "lucide-react";

export default function Navbar({
  activePage,
  onNavigate,
  isDark,
  onToggleTheme,
  lang,
  onChangeLang,
  t,
  user,
  onOpenAuth,
  onOpenPublish,
  onLogout,
  co2SavedKg,
}) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const navItems = [
    { id: "intro", label: t.navIntro || "Intro", icon: Compass },
    { id: "intracity", label: t.navIntracity || "Intracity", icon: Car },
    { id: "intercity", label: t.navIntercity || "Intercity", icon: Route },
    { id: "fares", label: t.navFares || "Fare Cap", icon: Calculator },
    { id: "system", label: t.navSystem || "System Design", icon: Cpu },
    { id: "profile", label: t.navProfile || "Profile", icon: User },
  ];

  const headerClass = isDark
    ? "border-slate-800/80 bg-slate-900/95 text-slate-100"
    : "border-slate-200 bg-white/95 text-slate-900";

  const handleNav = (id) => {
    onNavigate(id);
    setMobileMenuOpen(false);
  };

  return (
    <header className={`border-b backdrop-blur sticky top-0 z-[1000] transition-colors ${headerClass}`}>
      <div className="max-w-[1440px] mx-auto px-4 py-2.5 flex items-center justify-between gap-3">
        {/* Brand */}
        <button
          onClick={() => handleNav("intro")}
          className="flex items-center gap-2.5 text-left group"
        >
          <div className="h-9 w-9 rounded-xl bg-emerald-500/15 border border-emerald-500/40 flex items-center justify-center text-emerald-500 font-black tracking-tight group-hover:bg-emerald-500/25 transition">
            RS
          </div>
          <div>
            <div className="flex items-center gap-1.5">
              <span className="text-sm sm:text-base font-bold tracking-tight">RouteShare</span>
              <span className="rounded-md bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-bold text-emerald-500">
                24/7
              </span>
            </div>
            <p className="text-[11px] opacity-65 hidden xl:block">{t.brandSubtitle}</p>
          </div>
        </button>

        {/* Desktop Nav Links */}
        <nav className="hidden lg:flex items-center gap-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activePage === item.id;
            return (
              <button
                key={item.id}
                onClick={() => handleNav(item.id)}
                className={`flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
                  active
                    ? "bg-emerald-500/15 text-emerald-500 border border-emerald-500/30"
                    : "opacity-75 hover:opacity-100 hover:bg-slate-500/10"
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {item.label}
              </button>
            );
          })}
        </nav>

        {/* Right Controls */}
        <div className="flex items-center gap-2">
          <div className="hidden 2xl:flex items-center gap-1.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 px-2.5 py-1.5 text-xs text-emerald-500 font-medium">
            <Leaf className="w-3.5 h-3.5" /> {co2SavedKg.toFixed(1)} kg {t.co2Saved}
          </div>

          <div
            className={`hidden sm:flex items-center gap-1 rounded-xl border px-2 py-1.5 text-xs ${
              isDark ? "border-slate-700 bg-slate-950" : "border-slate-300 bg-slate-100"
            }`}
          >
            <Globe className="w-3.5 h-3.5 opacity-70" />
            <select
              value={lang}
              onChange={(e) => onChangeLang(e.target.value)}
              className="bg-transparent text-xs font-medium outline-none cursor-pointer"
            >
              <option value="en" className="text-slate-900">EN</option>
              <option value="mr" className="text-slate-900">मराठी</option>
              <option value="hi" className="text-slate-900">हिन्दी</option>
            </select>
          </div>

          <button
            onClick={onToggleTheme}
            title="Toggle Dark / Light Theme"
            className={`p-2 rounded-xl border transition ${
              isDark
                ? "border-slate-700 bg-slate-950 text-amber-300 hover:bg-slate-800"
                : "border-slate-300 bg-slate-100 text-slate-700 hover:bg-slate-200"
            }`}
          >
            {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>

          <button
            onClick={onOpenPublish}
            className="flex items-center gap-1 rounded-xl bg-emerald-500 px-3 py-2 text-xs font-semibold text-slate-950 hover:bg-emerald-400 transition"
          >
            <Plus className="w-4 h-4" /> <span className="hidden sm:inline">{t.offerSeat}</span>
          </button>

          {user?.kycVerified ? (
            <div className="hidden sm:flex items-center gap-1.5">
              <button
                onClick={() => handleNav("profile")}
                className={`flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-medium ${
                  isDark ? "border-slate-700 bg-slate-950" : "border-slate-300 bg-white"
                }`}
              >
                <UserCheck className="w-4 h-4 text-emerald-500" /> {user.name.split(" ")[0]}
              </button>
              <button
                onClick={onLogout}
                title="Logout"
                className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-2 text-rose-400 hover:bg-rose-500/20"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          ) : (
            <button
              onClick={onOpenAuth}
              className={`hidden sm:flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-medium transition ${
                isDark
                  ? "border-slate-700 bg-slate-950 hover:border-slate-500"
                  : "border-slate-300 bg-white hover:bg-slate-100"
              }`}
            >
              <ShieldCheck className="w-4 h-4 text-sky-500" /> {t.loginRegister}
            </button>
          )}

          {/* Mobile Menu Toggle */}
          <button
            onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
            className="lg:hidden p-2 rounded-xl border border-slate-700/50"
            aria-label="Toggle Menu"
          >
            {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {/* Mobile Dropdown Menu */}
      {mobileMenuOpen && (
        <div className={`lg:hidden border-t px-4 py-3 space-y-2 ${isDark ? "border-slate-800 bg-slate-900" : "border-slate-200 bg-white"}`}>
          <div className="grid grid-cols-2 gap-2">
            {navItems.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  onClick={() => handleNav(item.id)}
                  className={`flex items-center gap-2 rounded-xl px-3 py-2.5 text-xs font-semibold border ${
                    activePage === item.id
                      ? "border-emerald-500 bg-emerald-500/15 text-emerald-500"
                      : isDark
                      ? "border-slate-800 bg-slate-950 text-slate-300"
                      : "border-slate-200 bg-slate-50 text-slate-800"
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  {item.label}
                </button>
              );
            })}
          </div>
          <div className="flex items-center justify-between pt-2 border-t border-slate-700/40">
            <select
              value={lang}
              onChange={(e) => onChangeLang(e.target.value)}
              className={`rounded-lg border px-2.5 py-1.5 text-xs ${isDark ? "border-slate-700 bg-slate-950 text-white" : "border-slate-300 bg-white text-slate-900"}`}
            >
              <option value="en">English</option>
              <option value="mr">मराठी</option>
              <option value="hi">हिन्दी</option>
            </select>
            {user?.kycVerified ? (
              <button
                onClick={() => {
                  onLogout();
                  setMobileMenuOpen(false);
                }}
                className="rounded-lg bg-rose-500/15 border border-rose-500/40 px-3 py-1.5 text-xs font-semibold text-rose-400"
              >
                Logout ({user.name.split(" ")[0]})
              </button>
            ) : (
              <button
                onClick={() => {
                  onOpenAuth();
                  setMobileMenuOpen(false);
                }}
                className="rounded-lg bg-sky-500/15 border border-sky-500/40 px-3 py-1.5 text-xs font-semibold text-sky-400"
              >
                {t.loginRegister}
              </button>
            )}
          </div>
        </div>
      )}
    </header>
  );
}
