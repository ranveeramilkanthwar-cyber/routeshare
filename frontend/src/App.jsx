import { useEffect, useMemo, useState } from "react";
import {
  MapPin,
  Mic,
  Sparkles,
  ShieldCheck,
  Car,
  Bike,
  Plus,
  LocateFixed,
  Leaf,
  Moon,
  Sun,
  UserCheck,
  Globe,
  Navigation,
} from "lucide-react";
import LeafletMap from "./components/LeafletMap";
import OtpKycModal from "./components/OtpKycModal";
import PublishRideModal from "./components/PublishRideModal";
import ActiveRideSafety from "./components/ActiveRideSafety";
import LocationSearchPanel from "./components/LocationSearchPanel";
import { MAHARASHTRA_PLACES, MAHARASHTRA_SEED_RIDES } from "./data/maharashtraGeo";
import { TRANSLATIONS } from "./i18n/translations";
import { calculateMaxFuelCapInr, fetchOsrmRoute, formatClockTiming, matchPassengerToPolyline } from "./utils/spatial";
import { parseNaturalLanguageRideLocal } from "./utils/mlInference";

const DEFAULT_PREFS = [
  { label: "Home", short: "Pune", name: "Shivajinagar, Pune", lat: 18.5308, lng: 73.8475 },
  { label: "Work", short: "BKC", name: "Bandra Kurla Complex (BKC)", lat: 19.0653, lng: 72.8682 },
  { label: "Village", short: "Baramati", name: "Baramati", lat: 18.1517, lng: 74.5768 },
];

export default function App() {
  const [theme, setTheme] = useState(() => localStorage.getItem("rs_theme") || "dark");
  const [lang, setLang] = useState(() => localStorage.getItem("rs_lang") || "en");
  const isDark = theme === "dark";
  const t = TRANSLATIONS[lang] || TRANSLATIONS.en;

  const [rides, setRides] = useState(MAHARASHTRA_SEED_RIDES);
  const [center, setCenter] = useState({ name: "Pune", lat: 18.5308, lng: 73.8475 });
  const [userLocation, setUserLocation] = useState(null);
  const [pickup, setPickup] = useState({ lat: 18.5308, lng: 73.8475, name: "Shivajinagar, Pune" });
  const [dropoff, setDropoff] = useState({ lat: 19.0653, lng: 72.8682, name: "Bandra Kurla Complex (BKC)" });
  const [clickMode, setClickMode] = useState("pickup");
  const [corridorKm, setCorridorKm] = useState(12);
  const [savedPrefs, setSavedPrefs] = useState(DEFAULT_PREFS);

  const [nlQuery, setNlQuery] = useState("");
  const [vehicleFilter, setVehicleFilter] = useState("all");
  const [womenOnlyFilter, setWomenOnlyFilter] = useState(false);
  const [freeOnlyFilter, setFreeOnlyFilter] = useState(false);

  const [selectedRide, setSelectedRide] = useState(MAHARASHTRA_SEED_RIDES[0]);
  const [userRoute, setUserRoute] = useState(null); // { polyline, distanceKm, durationMin, streets }
  const [activeRide, setActiveRide] = useState(null);
  const [liveGps, setLiveGps] = useState(null);
  const [user, setUser] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem("routeshare_user") || "null");
    } catch {
      return null;
    }
  });
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [publishModalOpen, setPublishModalOpen] = useState(false);
  const [pendingAction, setPendingAction] = useState(null); // { type: 'publish' } | { type: 'book', ride }
  const [statusBanner, setStatusBanner] = useState("");

  useEffect(() => {
    localStorage.setItem("rs_theme", theme);
  }, [theme]);

  useEffect(() => {
    localStorage.setItem("rs_lang", lang);
  }, [lang]);

  // Automatically sync real OSRM street-level route, lanes & timing whenever pickup/dropoff changes
  useEffect(() => {
    let cancelled = false;
    async function syncRoute() {
      if (!pickup || !dropoff) return;
      const route = await fetchOsrmRoute(pickup, dropoff);
      if (cancelled) return;
      setUserRoute(route);
      const timing = formatClockTiming(10, route.durationMin);
      const capCar = calculateMaxFuelCapInr({ distanceKm: route.distanceKm, vehicleType: "car", seats: 2 });
      const capBike = calculateMaxFuelCapInr({ distanceKm: route.distanceKm, vehicleType: "bike", seats: 1 });

      // Update / inject live street-matched rides for the searched corridor
      setRides((prev) => {
        const customCar = {
          id: "live-car",
          driverName: "Omkar Deshpande",
          driverGender: "male",
          verifiedKyc: true,
          selfieMatched: true,
          rating: 4.96,
          vehicleType: "car",
          vehicleModel: "Maruti Baleno",
          plateNumber: "MH-12-RS-9102",
          originName: pickup.name || "Selected Pickup",
          destName: dropoff.name || "Selected Drop-off",
          corridorTag: route.streets?.[0] ? `Via ${route.streets[0]}` : "OSRM Live Route",
          departureTime: `${timing.depStr} → ${timing.arrStr} (${route.durationMin} min)`,
          seatsAvailable: 2,
          totalSeats: 3,
          isFree: false,
          priceInr: capCar.maxAllowedShareInr,
          commercialFareInr: capCar.commercialFareInr,
          womenOnly: false,
          distanceKm: route.distanceKm,
          boardingPin: "5192",
          polyline: route.polyline,
        };
        const customBike = {
          id: "live-bike",
          driverName: "Tejaswini Kulkarni",
          driverGender: "female",
          verifiedKyc: true,
          selfieMatched: true,
          rating: 4.99,
          vehicleType: "bike",
          vehicleModel: "TVS iQube EV",
          plateNumber: "MH-14-EV-4420",
          originName: pickup.name || "Selected Pickup",
          destName: dropoff.name || "Selected Drop-off",
          corridorTag: route.streets?.[1] ? `Via ${route.streets[1]}` : "OSRM Street Match",
          departureTime: `${timing.depStr} → ${timing.arrStr} (${route.durationMin} min)`,
          seatsAvailable: 1,
          totalSeats: 1,
          isFree: false,
          priceInr: capBike.maxAllowedShareInr,
          commercialFareInr: capBike.commercialFareInr,
          womenOnly: true,
          distanceKm: route.distanceKm,
          boardingPin: "8043",
          polyline: route.polyline,
        };
        const base = prev.filter((r) => r.id !== "live-car" && r.id !== "live-bike");
        return [customCar, customBike, ...base];
      });
      setSelectedRide((prevSel) =>
        prevSel?.id === "live-bike"
          ? prevSel
          : {
              id: "live-car",
              polyline: route.polyline,
              originName: pickup.name,
              destName: dropoff.name,
            }
      );
      setStatusBanner(
        `OSRM Live Sync: ${route.distanceKm} km • ${route.durationMin} min (${timing.depStr} → ${timing.arrStr})${
          route.streets?.length ? ` • Streets: ${route.streets.slice(0, 3).join(" → ")}` : ""
        }`
      );
    }
    syncRoute();
    return () => {
      cancelled = true;
    };
  }, [pickup, dropoff]);

  // Simulate live GPS telemetry along active ride polyline
  useEffect(() => {
    if (!activeRide?.polyline?.length) {
      setLiveGps(null);
      return;
    }
    let idx = 0;
    setLiveGps(activeRide.polyline[0]);
    const timer = setInterval(() => {
      idx = (idx + 1) % activeRide.polyline.length;
      setLiveGps(activeRide.polyline[idx]);
    }, 2500);
    return () => clearInterval(timer);
  }, [activeRide]);

  const handleUseMyLocation = () => {
    if (!navigator.geolocation) {
      setStatusBanner("Geolocation unavailable; using Pune, Maharashtra.");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const loc = { lat: pos.coords.latitude, lng: pos.coords.longitude, name: "My GPS Location" };
        setUserLocation(loc);
        setPickup(loc);
        setCenter(loc);
        setStatusBanner("Live GPS locked for Maharashtra corridor matching.");
      },
      () => {
        const fallback = { lat: 18.5308, lng: 73.8475, name: "Shivajinagar, Pune" };
        setUserLocation(fallback);
        setPickup(fallback);
        setCenter(fallback);
        setStatusBanner("GPS permission denied; centered on Pune, Maharashtra.");
      },
      { enableHighAccuracy: true, timeout: 6000 }
    );
  };

  const handleMapClick = async (coords) => {
    if (clickMode === "pickup") {
      setPickup({ ...coords, name: "Selected Map Pickup" });
      setClickMode("dropoff");
      setStatusBanner("Pickup pin set. Tap map again to set Drop-off.");
    } else {
      const nextDrop = { ...coords, name: "Selected Map Drop-off" };
      setDropoff(nextDrop);
      setClickMode("pickup");
      const route = await fetchOsrmRoute(pickup, nextDrop);
      setStatusBanner(`OSRM Route: ${route.distanceKm} km (~${route.durationMin} min).`);
    }
  };

  const handleNlSubmit = (e) => {
    e.preventDefault();
    if (!nlQuery.trim()) return;
    const parsed = parseNaturalLanguageRideLocal(nlQuery);
    setVehicleFilter(parsed.vehicleType);
    setWomenOnlyFilter(parsed.womenOnly);
    setFreeOnlyFilter(parsed.freeOnly);
    if (parsed.intent === "offer") {
      handleOpenPublish();
    } else {
      setStatusBanner(
        `Matched: ${parsed.vehicleType.toUpperCase()} • ${
          parsed.womenOnly ? "Women-Only • " : ""
        }Departing in ${parsed.departureMins}m`
      );
    }
  };

  const handleVoiceInput = () => {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      setStatusBanner("Voice input unavailable in this browser.");
      return;
    }
    const rec = new SpeechRecognition();
    rec.lang = lang === "mr" ? "mr-IN" : lang === "hi" ? "hi-IN" : "en-IN";
    rec.onresult = (event) => setNlQuery(event.results[0][0].transcript);
    rec.start();
  };

  const matchedRides = useMemo(() => {
    return rides
      .filter((r) => (vehicleFilter === "all" ? true : r.vehicleType === vehicleFilter))
      .filter((r) => (womenOnlyFilter ? r.womenOnly : true))
      .filter((r) => (freeOnlyFilter ? r.isFree : true))
      .map((r) => ({
        ...r,
        matchInfo: matchPassengerToPolyline(r.polyline, pickup, dropoff, corridorKm * 1000),
      }));
  }, [rides, vehicleFilter, womenOnlyFilter, freeOnlyFilter, pickup, dropoff, corridorKm]);

  const handleOpenPublish = () => {
    if (!user?.kycVerified) {
      setPendingAction({ type: "publish" });
      setAuthModalOpen(true);
      setStatusBanner("Login or Register + KYC required before adding a ride.");
      return;
    }
    setPublishModalOpen(true);
  };

  const handleBookRide = (ride) => {
    if (!user?.kycVerified) {
      setPendingAction({ type: "book", ride });
      setAuthModalOpen(true);
      setStatusBanner("Login or Register + KYC required before booking a ride.");
      return;
    }
    setActiveRide(ride);
    setSelectedRide(ride);
  };

  const handleLogout = () => {
    localStorage.removeItem("routeshare_user");
    setUser(null);
    setActiveRide(null);
    setStatusBanner("Logged out. Please Login or Register to book or add rides.");
  };

  const shellClass = isDark ? "bg-slate-950 text-slate-100" : "bg-slate-50 text-slate-900";
  const headerClass = isDark
    ? "border-slate-800/80 bg-slate-900/90"
    : "border-slate-200 bg-white/90";
  const cardClass = isDark
    ? "border-slate-800 bg-slate-900/75 text-slate-100"
    : "border-slate-200 bg-white text-slate-900 shadow-sm";

  return (
    <div className={`min-h-screen flex flex-col transition-colors ${shellClass}`}>
      {/* Senior-Craft Top Navigation */}
      <header className={`border-b backdrop-blur px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 sticky top-0 z-50 ${headerClass}`}>
        <div className="flex items-center gap-2.5">
          <div className="h-9 w-9 rounded-xl bg-emerald-500/15 border border-emerald-500/40 flex items-center justify-center text-emerald-500 font-black tracking-tight">
            RS
          </div>
          <div>
            <div className="flex items-center gap-1.5">
              <h1 className="text-sm sm:text-base font-bold tracking-tight">RouteShare</h1>
              <span className="rounded-md bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-bold text-emerald-500">
                MAHARASHTRA 24/7
              </span>
            </div>
            <p className="text-[11px] opacity-65 hidden sm:block">{t.brandSubtitle}</p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <div className="hidden xl:flex items-center gap-1.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 px-2.5 py-1.5 text-xs text-emerald-500 font-medium">
            <Leaf className="w-3.5 h-3.5" /> 28.4 kg {t.co2Saved}
          </div>

          {/* Language Switcher */}
          <div className={`flex items-center gap-1 rounded-xl border px-2 py-1.5 text-xs ${isDark ? "border-slate-700 bg-slate-950" : "border-slate-300 bg-slate-100"}`}>
            <Globe className="w-3.5 h-3.5 opacity-70" />
            <select
              value={lang}
              onChange={(e) => setLang(e.target.value)}
              className="bg-transparent text-xs font-medium outline-none cursor-pointer"
            >
              <option value="en" className="text-slate-900">EN</option>
              <option value="mr" className="text-slate-900">मराठी</option>
              <option value="hi" className="text-slate-900">हिन्दी</option>
            </select>
          </div>

          {/* Dark / Light Theme Toggle */}
          <button
            onClick={() => setTheme(isDark ? "light" : "dark")}
            title="Toggle Dark / Light Theme"
            className={`p-2 rounded-xl border transition ${isDark ? "border-slate-700 bg-slate-950 text-amber-300 hover:bg-slate-800" : "border-slate-300 bg-slate-100 text-slate-700 hover:bg-slate-200"}`}
          >
            {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>

          <button
            onClick={handleOpenPublish}
            className="flex items-center gap-1 rounded-xl bg-emerald-500 px-3 py-2 text-xs font-semibold text-slate-950 hover:bg-emerald-400 transition"
          >
            <Plus className="w-4 h-4" /> {t.offerSeat}
          </button>

          {user?.kycVerified ? (
            <div className="flex items-center gap-1.5">
              <span className={`flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-medium ${isDark ? "border-slate-700 bg-slate-950" : "border-slate-300 bg-white"}`}>
                <UserCheck className="w-4 h-4 text-emerald-500" /> {user.name.split(" ")[0]}
              </span>
              <button
                onClick={handleLogout}
                className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-2.5 py-2 text-xs font-medium text-rose-400 hover:bg-rose-500/20"
              >
                Logout
              </button>
            </div>
          ) : (
            <button
              onClick={() => setAuthModalOpen(true)}
              className={`flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-medium transition ${isDark ? "border-slate-700 bg-slate-950 hover:border-slate-500" : "border-slate-300 bg-white hover:bg-slate-100"}`}
            >
              <ShieldCheck className="w-4 h-4 text-sky-500" /> {t.loginRegister}
            </button>
          )}
        </div>
      </header>

      {/* Main Split Workspace */}
      <main className="flex-1 grid grid-cols-1 lg:grid-cols-12 gap-4 p-4 max-w-[1440px] w-full mx-auto">
        {/* Left Column: Search, Preferences, Filters & Matched Rides */}
        <section className="lg:col-span-5 flex flex-col gap-3">
          <form
            onSubmit={handleNlSubmit}
            className={`flex items-center gap-2 rounded-2xl border p-2 shadow-sm ${cardClass}`}
          >
            <Sparkles className="w-4 h-4 text-emerald-500 ml-2 shrink-0" />
            <input
              value={nlQuery}
              onChange={(e) => setNlQuery(e.target.value)}
              placeholder={t.nlPlaceholder}
              className="w-full bg-transparent text-xs sm:text-sm outline-none"
            />
            <button
              type="button"
              onClick={handleVoiceInput}
              className="p-2 rounded-xl opacity-70 hover:opacity-100"
            >
              <Mic className="w-4 h-4" />
            </button>
            <button
              type="submit"
              className="rounded-xl bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-emerald-400"
            >
              {t.matchBtn}
            </button>
          </form>

          <LocationSearchPanel
            t={t}
            isDark={isDark}
            pickupLabel={pickup.name}
            dropoffLabel={dropoff.name}
            corridorKm={corridorKm}
            onCorridorKmChange={setCorridorKm}
            onSelectPickup={(p) => {
              setPickup(p);
              setCenter(p);
            }}
            onSelectDropoff={(d) => setDropoff(d)}
            savedPrefs={savedPrefs}
            onSavePref={(name) => {
              if (!name) return;
              setSavedPrefs((prev) => [
                ...prev.slice(0, 3),
                { label: "Saved", short: name.split(",")[0].slice(0, 10), name, lat: dropoff.lat, lng: dropoff.lng },
              ]);
            }}
          />

          {/* Filter Chips */}
          <div className="flex flex-wrap items-center gap-1.5">
            {[
              { id: "all", label: t.allRides },
              { id: "car", label: t.car, icon: Car },
              { id: "bike", label: t.bike, icon: Bike },
            ].map((chip) => (
              <button
                key={chip.id}
                onClick={() => setVehicleFilter(chip.id)}
                className={`flex items-center gap-1 rounded-full px-3 py-1.5 text-xs font-medium border transition ${
                  vehicleFilter === chip.id
                    ? "bg-emerald-500/20 border-emerald-500 text-emerald-500"
                    : `${cardClass} opacity-75 hover:opacity-100`
                }`}
              >
                {chip.icon && <chip.icon className="w-3.5 h-3.5" />}
                {chip.label}
              </button>
            ))}

            <button
              onClick={() => setWomenOnlyFilter(!womenOnlyFilter)}
              className={`flex items-center gap-1 rounded-full px-3 py-1.5 text-xs font-medium border transition ${
                womenOnlyFilter
                  ? "bg-pink-500/20 border-pink-500 text-pink-500"
                  : `${cardClass} opacity-75 hover:opacity-100`
              }`}
            >
              <Moon className="w-3.5 h-3.5" /> {t.womenOnly}
            </button>

            <button
              onClick={() => setFreeOnlyFilter(!freeOnlyFilter)}
              className={`rounded-full px-3 py-1.5 text-xs font-medium border transition ${
                freeOnlyFilter
                  ? "bg-sky-500/20 border-sky-500 text-sky-500"
                  : `${cardClass} opacity-75 hover:opacity-100`
              }`}
            >
              {t.freeRides}
            </button>
          </div>

          {statusBanner && (
            <div className="rounded-xl bg-sky-500/10 border border-sky-500/30 px-3 py-2 text-xs text-sky-400">
              {statusBanner}
            </div>
          )}

          {activeRide && (
            <ActiveRideSafety ride={activeRide} onEndRide={() => setActiveRide(null)} />
          )}

          {/* Ride List */}
          <div className="space-y-2.5 overflow-y-auto max-h-[480px] pr-1">
            {matchedRides.map((ride) => (
              <div
                key={ride.id}
                onClick={() => setSelectedRide(ride)}
                className={`cursor-pointer rounded-2xl border p-3.5 transition ${
                  selectedRide?.id === ride.id
                    ? "border-emerald-500 ring-1 ring-emerald-500/40 " + cardClass
                    : cardClass
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-sm font-bold">{ride.driverName}</span>
                      <span className="inline-flex items-center gap-0.5 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-500">
                        <ShieldCheck className="w-3 h-3" /> {t.verified}
                      </span>
                      {ride.corridorTag && (
                        <span className="rounded-full bg-sky-500/15 px-2 py-0.5 text-[10px] font-medium text-sky-400">
                          {ride.corridorTag}
                        </span>
                      )}
                      {ride.womenOnly && (
                        <span className="rounded-full bg-pink-500/15 px-2 py-0.5 text-[10px] font-semibold text-pink-400">
                          {t.womenOnly}
                        </span>
                      )}
                    </div>
                    <p className="text-xs opacity-70 mt-0.5">
                      {ride.vehicleType === "bike" ? "🏍️" : "🚗"} {ride.vehicleModel} •{" "}
                      {ride.departureTime} • {ride.seatsAvailable} seat(s)
                    </p>
                  </div>

                  <div className="text-right shrink-0">
                    {ride.isFree ? (
                      <span className="text-sm font-extrabold text-sky-500">{t.freeTag}</span>
                    ) : (
                      <>
                        <div className="text-base font-extrabold text-emerald-500">
                          ₹{ride.priceInr}
                        </div>
                        <div className="text-[10px] opacity-60 line-through">
                          Ola/Uber/Rapido ₹{ride.commercialFareInr}
                        </div>
                        <div className="text-[10px] font-semibold text-emerald-400">
                          Save {Math.round((1 - ride.priceInr / Math.max(1, ride.commercialFareInr)) * 100)}%
                        </div>
                      </>
                    )}
                  </div>
                </div>

                <div className="mt-2.5 flex items-center justify-between text-xs border-t border-slate-500/20 pt-2">
                  <div className="truncate max-w-[66%]">
                    <span className="text-emerald-500 font-medium">{ride.originName}</span> →{" "}
                    <span>{ride.destName}</span>
                  </div>
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      handleBookRide(ride);
                    }}
                    className="rounded-xl bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-emerald-400"
                  >
                    {t.requestSeat}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Right Column: Interactive Maharashtra & Interstate Leaflet 2.0 Map */}
        <section className="lg:col-span-7 flex flex-col gap-2 min-h-[460px] lg:min-h-[680px]">
          <div className={`flex flex-wrap items-center justify-between gap-2 rounded-2xl border px-3 py-2 ${cardClass}`}>
            <div className="flex items-center gap-2 text-xs">
              <MapPin className="w-4 h-4 text-emerald-500" />
              <span>
                {t.tapMapHint}:{" "}
                <strong className="uppercase text-emerald-500">{clickMode}</strong>
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                value={center.name || ""}
                onChange={(e) => {
                  const p = MAHARASHTRA_PLACES.find((x) => x.name === e.target.value);
                  if (p) {
                    const nextCenter = { name: p.name, lat: p.lat, lng: p.lng };
                    setCenter(nextCenter);
                    setPickup(nextCenter);
                    setSelectedRide(null);
                    setStatusBanner(`Map & Pickup synced to ${p.name} (${p.district}).`);
                  }
                }}
                className={`rounded-xl border px-2.5 py-1.5 text-xs outline-none ${isDark ? "border-slate-700 bg-slate-950 text-white" : "border-slate-300 bg-slate-50 text-slate-900"}`}
              >
                {MAHARASHTRA_PLACES.map((c) => (
                  <option key={`${c.name}-${c.district}`} value={c.name}>
                    {c.name} ({c.district})
                  </option>
                ))}
              </select>

              <button
                onClick={handleUseMyLocation}
                className="flex items-center gap-1 rounded-xl bg-sky-500/15 border border-sky-500/40 px-3 py-1.5 text-xs font-semibold text-sky-400 hover:bg-sky-500/25"
              >
                <LocateFixed className="w-3.5 h-3.5" /> {t.useMyLocation}
              </button>

              {liveGps && (
                <span className="flex items-center gap-1 rounded-xl bg-amber-500/15 px-2.5 py-1 text-[11px] font-semibold text-amber-400">
                  <Navigation className="w-3 h-3" /> Live GPS
                </span>
              )}
            </div>
          </div>

          <div className={`flex-1 rounded-2xl border overflow-hidden min-h-[420px] ${cardClass}`}>
            <LeafletMap
              center={center}
              userLocation={userLocation}
              pickup={pickup}
              dropoff={dropoff}
              userRoutePolyline={userRoute?.polyline}
              selectedRide={selectedRide}
              liveGps={liveGps}
              theme={theme}
              onMapClick={handleMapClick}
            />
          </div>
        </section>
      </main>

      <OtpKycModal
        open={authModalOpen}
        onClose={() => {
          setAuthModalOpen(false);
          setPendingAction(null);
        }}
        user={user}
        onAuthenticated={(u) => {
          setUser(u);
          setStatusBanner(`Verified as ${u.name} (${u.docType} + Live Selfie).`);
          if (pendingAction?.type === "publish") {
            setPublishModalOpen(true);
          } else if (pendingAction?.type === "book" && pendingAction.ride) {
            setActiveRide(pendingAction.ride);
            setSelectedRide(pendingAction.ride);
          }
          setPendingAction(null);
        }}
      />

      <PublishRideModal
        open={publishModalOpen}
        onClose={() => setPublishModalOpen(false)}
        user={user}
        onPublish={(newRide) => {
          setRides((prev) => [newRide, ...prev]);
          setSelectedRide(newRide);
          setStatusBanner("Route published live across Maharashtra!");
        }}
      />
    </div>
  );
}
