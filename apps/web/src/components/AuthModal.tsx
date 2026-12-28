"use client";
import { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ShieldCheck, X } from "lucide-react";
import { api } from "@/lib/api";
import { useAppStore } from "@/store/useAppStore";

export default function AuthModal() {
  const { authOpen, setAuthOpen, setAuth, showToast } = useAppStore();
  const [tab, setTab] = useState<"login" | "register">("login");
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("rohan.rider@routeshare.in");
  const [phone, setPhone] = useState("+919876543212");
  const [password, setPassword] = useState("RouteShare@2026");
  const [gender, setGender] = useState<"male" | "female" | "other" | "unspecified">("unspecified");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const res =
        tab === "login"
          ? await api.auth.login({ email, password })
          : await api.auth.register({ fullName, email, phone, password, gender, role: "both" });
      setAuth(res.user, res.token);
      setAuthOpen(false);
      showToast(`Signed in as ${res.user.fullName}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Authentication failed");
    } finally {
      setLoading(false);
    }
  };

  const quickLogin = async (demoEmail: string) => {
    setError("");
    setLoading(true);
    try {
      const res = await api.auth.login({ email: demoEmail, password: "RouteShare@2026" });
      setAuth(res.user, res.token);
      setAuthOpen(false);
      showToast(`Signed in as ${res.user.fullName}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Demo sign-in failed — run npm run seed");
    } finally {
      setLoading(false);
    }
  };

  return (
    <AnimatePresence>
      {authOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-[1200] flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm"
        >
          <motion.div
            initial={{ scale: 0.96, y: 12 }}
            animate={{ scale: 1, y: 0 }}
            exit={{ scale: 0.96, y: 12 }}
            className="w-full max-w-md rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-card)] p-6 shadow-2xl"
          >
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2 font-bold text-[#0F766E]">
                <ShieldCheck className="w-5 h-5" /> RouteShare Account
              </div>
              <button onClick={() => setAuthOpen(false)} className="opacity-60 hover:opacity-100">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-[var(--bg-canvas)] p-1 border border-[var(--border-soft)] mb-4">
              {(["login", "register"] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setTab(t)}
                  className={`rounded-lg py-1.5 text-xs font-semibold capitalize transition ${
                    tab === t ? "bg-[#0F766E] text-white" : "opacity-70 hover:opacity-100"
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>

            {error && (
              <div className="mb-3 rounded-xl bg-[#DC2626]/10 border border-[#DC2626]/30 px-3 py-2 text-xs text-[#DC2626]">
                {error}
              </div>
            )}

            <form onSubmit={submit} className="space-y-3">
              {tab === "register" && (
                <>
                  <input
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Full Name"
                    className="w-full rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)] px-3 py-2.5 text-sm outline-none"
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      required
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="+919876543210"
                      className="w-full rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)] px-3 py-2 text-xs outline-none"
                    />
                    <select
                      value={gender}
                      onChange={(e) => setGender(e.target.value as typeof gender)}
                      className="w-full rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)] px-2.5 py-2 text-xs outline-none"
                    >
                      <option value="unspecified">Gender (Optional)</option>
                      <option value="female">Female (Women-Only Eligible)</option>
                      <option value="male">Male</option>
                      <option value="other">Other</option>
                    </select>
                  </div>
                </>
              )}

              <input
                required
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="Email"
                className="w-full rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)] px-3 py-2.5 text-sm outline-none"
              />
              <input
                required
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Password"
                className="w-full rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)] px-3 py-2.5 text-sm outline-none"
              />

              <motion.button
                whileTap={{ scale: 0.97 }}
                type="submit"
                disabled={loading}
                className="w-full rounded-xl bg-[#0F766E] hover:bg-[#0D9488] py-2.5 text-sm font-semibold text-white transition"
              >
                {loading ? "Please wait..." : tab === "login" ? "Sign In" : "Create Account"}
              </motion.button>
            </form>

            <div className="mt-4 pt-3 border-t border-[var(--border-soft)] space-y-2">
              <div className="text-[11px] text-[var(--text-muted)]">Instant Demo Accounts:</div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => quickLogin("rohan.rider@routeshare.in")}
                  className="rounded-xl border border-[var(--border-soft)] py-1.5 text-[11px] font-medium hover:border-[#0F766E]"
                >
                  Demo Passenger
                </button>
                <button
                  type="button"
                  onClick={() => quickLogin("aarav.driver@routeshare.in")}
                  className="rounded-xl border border-[var(--border-soft)] py-1.5 text-[11px] font-medium hover:border-[#0F766E]"
                >
                  Demo Driver
                </button>
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
