"use client";
import { useEffect } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { BarChart3, Compass, Moon, PlusCircle, ShieldCheck, Sun, UserCheck } from "lucide-react";
import { api } from "@/lib/api";
import { useAppStore } from "@/store/useAppStore";
import AuthModal from "./AuthModal";

export default function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { user, setAuth, darkMode, setDarkMode, setAuthOpen, logout, toast } = useAppStore();

  useEffect(() => {
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => {});
    }
    const savedDark = localStorage.getItem("rs_night_mode");
    const hour = new Date().getHours();
    if (savedDark === "1" || (savedDark === null && (hour >= 20 || hour < 6))) {
      setDarkMode(true);
    }
    const token = localStorage.getItem("rs_jwt");
    if (token) {
      api.auth
        .me()
        .then((res) => setAuth(res.user, token))
        .catch(() => logout());
    }
  }, []);

  const links = [
    { href: "/", label: "Discover", icon: Compass },
    { href: "/rides/publish", label: "Publish", icon: PlusCircle },
    { href: "/verify", label: "KYC Verify", icon: ShieldCheck },
    { href: "/dashboard", label: "Impact", icon: BarChart3 },
  ];

  return (
    <div className="min-h-screen flex flex-col bg-[var(--bg-canvas)] text-[var(--text-main)] pb-16 md:pb-0">
      <header className="sticky top-0 z-[950] border-b border-[var(--border-soft)] bg-[var(--bg-card)]/90 backdrop-blur">
        <div className="max-w-7xl mx-auto px-4 py-3 flex items-center justify-between gap-4">
          <Link href="/" className="flex items-center gap-2.5">
            <div className="h-9 w-9 rounded-xl bg-[#0F766E] text-white font-black flex items-center justify-center text-sm shadow-sm">
              RS
            </div>
            <div>
              <div className="font-bold text-sm sm:text-base leading-none">RouteShare</div>
              <div className="text-[11px] text-[var(--text-muted)]">24/7 Peer-to-Peer Mobility</div>
            </div>
          </Link>

          <nav className="hidden md:flex items-center gap-1">
            {links.map((item) => {
              const Icon = item.icon;
              const active = pathname === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
                    active ? "bg-[#0F766E]/12 text-[#0F766E]" : "text-[var(--text-muted)] hover:text-[var(--text-main)]"
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  {item.label}
                </Link>
              );
            })}
          </nav>

          <div className="flex items-center gap-2">
            <button
              onClick={() => setDarkMode(!darkMode)}
              title={darkMode ? "Switch to Warm-White Mode" : "Switch to Night-Safety Dark Mode"}
              className="rounded-xl border border-[var(--border-soft)] p-2 text-[var(--text-muted)] hover:text-[var(--text-main)]"
            >
              {darkMode ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4" />}
            </button>

            {user ? (
              <div className="flex items-center gap-2">
                <Link
                  href="/dashboard"
                  className="flex items-center gap-1.5 rounded-xl border border-[var(--border-soft)] px-3 py-2 text-xs font-semibold"
                >
                  <UserCheck className="w-4 h-4 text-[#16A34A]" />
                  <span className="hidden sm:inline">{user.fullName.split(" ")[0]}</span>
                </Link>
                <button
                  onClick={logout}
                  className="rounded-xl border border-[var(--border-soft)] px-2.5 py-2 text-xs text-[var(--text-muted)] hover:text-[#DC2626]"
                >
                  Sign Out
                </button>
              </div>
            ) : (
              <button
                onClick={() => setAuthOpen(true)}
                className="rounded-xl bg-[#0F766E] hover:bg-[#0D9488] px-3.5 py-2 text-xs font-semibold text-white transition"
              >
                Sign In / Register
              </button>
            )}
          </div>
        </div>
      </header>

      {toast && (
        <div className="fixed top-16 right-4 z-[1300] rounded-xl bg-[#111827] text-white px-4 py-2.5 text-xs font-medium shadow-xl border border-white/10">
          {toast}
        </div>
      )}

      <main className="flex-1">{children}</main>

      {/* Mobile Bottom Nav */}
      <nav className="md:hidden fixed bottom-0 left-0 right-0 z-[950] border-t border-[var(--border-soft)] bg-[var(--bg-card)]/95 backdrop-blur grid grid-cols-4">
        {links.map((item) => {
          const Icon = item.icon;
          const active = pathname === item.href;
          return (
            <Link
              key={item.href}
              href={item.href}
              className={`flex flex-col items-center justify-center py-2 text-[10px] font-semibold ${
                active ? "text-[#0F766E]" : "text-[var(--text-muted)]"
              }`}
            >
              <Icon className="w-4 h-4 mb-0.5" />
              {item.label}
            </Link>
          );
        })}
      </nav>

      <AuthModal />
    </div>
  );
}
