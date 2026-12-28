import { ShieldCheck, User, MapPin, Leaf, PhoneCall, Star, LogOut, IndianRupee } from "lucide-react";

export default function ProfilePage({
  isDark,
  user,
  onOpenAuth,
  onLogout,
  savedPrefs,
  rideHistory,
  co2SavedKg,
}) {
  const card = isDark
    ? "border-slate-800 bg-slate-900/80 text-slate-100"
    : "border-slate-200 bg-white text-slate-900 shadow-sm";

  if (!user?.kycVerified) {
    return (
      <div className="max-w-xl mx-auto px-4 py-14 text-center">
        <div className={`rounded-3xl border p-8 space-y-4 ${card}`}>
          <ShieldCheck className="w-12 h-12 text-sky-400 mx-auto" />
          <h2 className="text-xl font-bold">Sign In or Register to View Profile</h2>
          <p className="text-xs opacity-70">
            Complete 6-digit OTP verification, Government ID check, and Live Selfie Match to
            unlock your RouteShare Trust Badge, Guardian SOS settings, and Ride History.
          </p>
          <button
            onClick={onOpenAuth}
            className="rounded-xl bg-emerald-500 px-6 py-2.5 text-sm font-bold text-slate-950 hover:bg-emerald-400 transition"
          >
            Login / Register Now
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-4xl mx-auto px-4 py-8 space-y-6">
      <div className={`rounded-2xl border p-6 flex flex-wrap items-center justify-between gap-4 ${card}`}>
        <div className="flex items-center gap-4">
          <div className="h-14 w-14 rounded-2xl bg-emerald-500/15 border border-emerald-500/40 flex items-center justify-center text-emerald-500">
            <User className="w-7 h-7" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-xl font-extrabold">{user.name}</h1>
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-bold text-emerald-500">
                <ShieldCheck className="w-3.5 h-3.5" /> KYC + Selfie Verified
              </span>
            </div>
            <p className="text-xs opacity-70 mt-0.5">
              {user.phone} • Home District: {user.homeDistrict || "Pune"} • {user.docType} ({user.docNumber})
            </p>
          </div>
        </div>

        <button
          onClick={onLogout}
          className="flex items-center gap-1.5 rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-2 text-xs font-semibold text-rose-400 hover:bg-rose-500/20"
        >
          <LogOut className="w-4 h-4" /> Logout
        </button>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className={`rounded-2xl border p-5 ${card}`}>
          <div className="text-xs opacity-70 flex items-center gap-1.5">
            <IndianRupee className="w-4 h-4 text-emerald-500" /> Fuel & Fare Saved
          </div>
          <div className="text-2xl font-black text-emerald-500 mt-1">
            ₹{rideHistory.reduce((acc, r) => acc + Math.max(0, (r.commercialFareInr || 0) - (r.priceInr || 0)), 0) + 1240}
          </div>
        </div>
        <div className={`rounded-2xl border p-5 ${card}`}>
          <div className="text-xs opacity-70 flex items-center gap-1.5">
            <Leaf className="w-4 h-4 text-emerald-500" /> Total CO₂ Saved
          </div>
          <div className="text-2xl font-black text-emerald-500 mt-1">{co2SavedKg.toFixed(1)} kg</div>
        </div>
        <div className={`rounded-2xl border p-5 ${card}`}>
          <div className="text-xs opacity-70 flex items-center gap-1.5">
            <PhoneCall className="w-4 h-4 text-sky-400" /> Guardian SOS Contact
          </div>
          <div className="text-lg font-bold mt-1">{user.guardianPhone || "+91 9822001122"}</div>
        </div>
        <div className={`rounded-2xl border p-5 ${card}`}>
          <div className="text-xs opacity-70 flex items-center gap-1.5">
            <Star className="w-4 h-4 text-amber-400" /> Saved Preferences
          </div>
          <div className="text-sm font-semibold mt-1">{savedPrefs.length} Routes Saved</div>
        </div>
      </div>

      <div className={`rounded-2xl border p-6 space-y-3 ${card}`}>
        <h2 className="text-sm font-bold flex items-center gap-2">
          <MapPin className="w-4 h-4 text-emerald-500" /> Recent Rides & Bookings
        </h2>
        {rideHistory.length === 0 ? (
          <p className="text-xs opacity-65">No rides booked or published in this session yet.</p>
        ) : (
          <div className="space-y-2">
            {rideHistory.map((r, i) => (
              <div
                key={`${r.id}-${i}`}
                className="flex items-center justify-between rounded-xl border border-slate-700/30 px-3 py-2.5 text-xs"
              >
                <div>
                  <div className="font-semibold">
                    {r.originName} → {r.destName}
                  </div>
                  <div className="opacity-65">
                    {r.vehicleModel} • {r.departureTime}
                  </div>
                </div>
                <span className="font-bold text-emerald-500">
                  {r.isFree ? "FREE" : `₹${r.priceInr}`}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
