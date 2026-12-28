"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { IndianRupee, Leaf, PhoneCall, Plus, ShieldCheck, Star, Trash2 } from "lucide-react";
import type { EmergencyContact, RideBooking, TrustReview } from "@routeshare/shared";
import { api } from "@/lib/api";
import { useAppStore } from "@/store/useAppStore";

const IMPACT_SERIES = [
  { month: "Sep", savedInr: 420, co2Kg: 8.4 },
  { month: "Oct", savedInr: 680, co2Kg: 13.1 },
  { month: "Nov", savedInr: 910, co2Kg: 18.7 },
  { month: "Dec", savedInr: 1240, co2Kg: 24.5 },
];

export default function DashboardPage() {
  const { user, setAuthOpen, showToast } = useAppStore();
  const [contacts, setContacts] = useState<EmergencyContact[]>([]);
  const [bookings, setBookings] = useState<RideBooking[]>([]);
  const [reviews, setReviews] = useState<TrustReview[]>([]);
  const [cName, setCName] = useState("");
  const [cPhone, setCPhone] = useState("");
  const [cRel, setCRel] = useState("Family");

  const loadProfile = async () => {
    try {
      const res = await api.auth.me();
      setContacts(res.contacts);
      setBookings(res.bookings);
      setReviews(res.reviews);
    } catch {}
  };

  useEffect(() => {
    if (user) loadProfile();
  }, [user?.id]);

  if (!user) {
    return (
      <div className="max-w-lg mx-auto px-4 py-16 text-center space-y-4">
        <div className="rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-card)] p-8 space-y-3">
          <ShieldCheck className="w-10 h-10 text-[#0F766E] mx-auto" />
          <h1 className="text-lg font-extrabold">Sign In to View Impact & Contacts</h1>
          <p className="text-xs text-[var(--text-muted)]">
            Track your fuel savings, CO₂ reductions, bookings, and Emergency Guardian contacts.
          </p>
          <button
            onClick={() => setAuthOpen(true)}
            className="rounded-xl bg-[#0F766E] px-5 py-2.5 text-xs font-bold text-white"
          >
            Sign In / Register
          </button>
        </div>
      </div>
    );
  }

  const handleAddContact = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await api.contacts.add({ name: cName, phone: cPhone, relationship: cRel, notifyOnNightRide: true });
      setContacts((prev) => [...prev, res.contact]);
      setCName("");
      setCPhone("");
      showToast("Emergency contact saved");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Could not add contact");
    }
  };

  return (
    <div className="max-w-6xl mx-auto px-4 py-8 space-y-6">
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-card)] p-5">
          <div className="text-xs text-[var(--text-muted)] flex items-center gap-1.5">
            <IndianRupee className="w-4 h-4 text-[#0F766E]" /> Fuel Money Saved
          </div>
          <div className="text-2xl font-black text-[#0F766E] mt-1 tabular-nums">₹{user.fuelMoneySavedInr + 1240}</div>
        </div>
        <div className="rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-card)] p-5">
          <div className="text-xs text-[var(--text-muted)] flex items-center gap-1.5">
            <Leaf className="w-4 h-4 text-[#16A34A]" /> CO₂ Reduced
          </div>
          <div className="text-2xl font-black text-[#16A34A] mt-1 tabular-nums">{(user.co2SavedKg + 24.5).toFixed(1)} kg</div>
        </div>
        <div className="rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-card)] p-5">
          <div className="text-xs text-[var(--text-muted)] flex items-center gap-1.5">
            <Star className="w-4 h-4 text-amber-400" /> Community Trust Score
          </div>
          <div className="text-2xl font-black mt-1 tabular-nums">{user.trustScore} / 5.0</div>
        </div>
      </div>

      {/* Recharts Impact Chart */}
      <div className="rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-card)] p-5 space-y-3">
        <h2 className="text-sm font-bold">Monthly Fuel Savings (₹) & Emission Reductions</h2>
        <div className="h-56 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={IMPACT_SERIES}>
              <XAxis dataKey="month" fontSize={12} />
              <YAxis fontSize={12} />
              <Tooltip />
              <Bar dataKey="savedInr" fill="#0F766E" radius={[6, 6, 0, 0]} name="Fuel Saved (₹)" />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Emergency Contacts CRUD */}
        <div className="rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-card)] p-5 space-y-3">
          <h2 className="text-sm font-bold flex items-center gap-2">
            <PhoneCall className="w-4 h-4 text-[#DC2626]" /> Emergency Guardian Contacts
          </h2>
          <form onSubmit={handleAddContact} className="grid grid-cols-3 gap-2">
            <input
              required
              value={cName}
              onChange={(e) => setCName(e.target.value)}
              placeholder="Name"
              className="rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)] px-2.5 py-2 text-xs outline-none"
            />
            <input
              required
              value={cPhone}
              onChange={(e) => setCPhone(e.target.value)}
              placeholder="+9198..."
              className="rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)] px-2.5 py-2 text-xs outline-none"
            />
            <button type="submit" className="rounded-xl bg-[#0F766E] text-white text-xs font-semibold flex items-center justify-center gap-1">
              <Plus className="w-3.5 h-3.5" /> Add
            </button>
          </form>
          <div className="space-y-2">
            {contacts.map((c) => (
              <div key={c.id} className="flex items-center justify-between rounded-xl border border-[var(--border-soft)] px-3 py-2 text-xs">
                <div>
                  <strong>{c.name}</strong> ({c.relationship}) • <span className="tabular-nums">{c.phone}</span>
                </div>
                <button
                  onClick={async () => {
                    await api.contacts.remove(c.id);
                    setContacts((prev) => prev.filter((x) => x.id !== c.id));
                  }}
                  className="text-[var(--text-muted)] hover:text-[#DC2626]"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        </div>

        {/* Bookings & AI Trust Summaries */}
        <div className="rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-card)] p-5 space-y-3">
          <h2 className="text-sm font-bold">Your Trips & AI Trust Summaries</h2>
          <div className="space-y-2 max-h-60 overflow-y-auto">
            {bookings.map((b) => (
              <Link
                key={b.id}
                href={`/trips/${b.id}`}
                className="flex items-center justify-between rounded-xl border border-[var(--border-soft)] px-3 py-2.5 text-xs hover:border-[#0F766E]"
              >
                <div>
                  <div className="font-semibold">{b.pickupName} → {b.dropoffName}</div>
                  <div className="text-[11px] text-[var(--text-muted)]">PIN: {b.boardingPin} • Status: {b.status}</div>
                </div>
                <span className="font-bold text-[#0F766E]">Open Cockpit →</span>
              </Link>
            ))}
            {reviews.map((r) => (
              <div key={r.id} className="rounded-xl bg-[#DCFCE7]/50 dark:bg-[#16A34A]/10 px-3 py-2 text-xs">
                <strong>{r.rating}/5 ★</strong> — {r.aiSummary}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
