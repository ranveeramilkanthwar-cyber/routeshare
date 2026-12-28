import { useEffect, useMemo, useState } from "react";
import {
  MapPin,
  Mic,
  Sparkles,
  ShieldCheck,
  Car,
  Bike,
  LocateFixed,
  Moon,
  Navigation,
  Route,
} from "lucide-react";
import Navbar from "./components/Navbar";
import LeafletMap from "./components/LeafletMap";
import OtpKycModal from "./components/OtpKycModal";
import PublishRideModal from "./components/PublishRideModal";
import ActiveRideSafety from "./components/ActiveRideSafety";
import LocationSearchPanel from "./components/LocationSearchPanel";
import IntroPage from "./pages/IntroPage";
import ProfilePage from "./pages/ProfilePage";
import { MAHARASHTRA_PLACES, MAHARASHTRA_SEED_RIDES, TEMPLE_SHORTCUTS } from "./data/maharashtraGeo";
import { TRANSLATIONS } from "./i18n/translations";
import { db } from "./utils/database";
import {
  calculateMaxFuelCapInr,
  fetchOsrmRoute,
  formatClockTiming,
  matchPassengerToPolyline,
} from "./utils/spatial";
import { parseNaturalLanguageRideLocal } from "./utils/mlInference";

const DEFAULT_PREFS = [
  { label: "Home", short: "Pune", name: "Shivajinagar, Pune", lat: 18.5308, lng: 73.8475 },
  { label: "Work", short: "BKC", name: "Bandra Kurla Complex (BKC)", lat: 19.0653, lng: 72.8682 },
  { label: "Village", short: "Baramati", name: "Baramati", lat: 18.1517, lng: 74.5768 },
];

const VALID_PAGES = ["intro", "intracity", "intercity", "profile"];

export default function App() {
  const [activePage, setActivePage] = useState(() => {
    const hash = window.location.hash.replace("#", "");
    return VALID_PAGES.includes(hash) ? hash : "intracity";
  });
  const [theme, setTheme] = useState(() => localStorage.getItem("rs_theme") || "dark");
  const [lang, setLang] = useState(() => localStorage.getItem("rs_lang") || "en");
  const isDark = theme === "dark" || theme === "forest";
  const t = TRANSLATIONS[lang] || TRANSLATIONS.en;

  const [rides, setRides] = useState(MAHARASHTRA_SEED_RIDES);
  const [center, setCenter] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem("rs_last_pickup") || "null") || { name: "Maharashtra", lat: 19.076, lng: 74.5 };
    } catch {
      return { name: "Maharashtra", lat: 19.076, lng: 74.5 };
    }
  });
  const [userLocation, setUserLocation] = useState(null);
  const [pickup, setPickup] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem("rs_last_pickup") || "null");
    } catch {
      return null;
    }
  });
  const [dropoff, setDropoff] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem("rs_last_dropoff") || "null");
    } catch {
      return null;
    }
  });
  const [clickMode, setClickMode] = useState("pickup");
  const [corridorKm, setCorridorKm] = useState(12);
  const [savedPrefs, setSavedPrefs] = useState(DEFAULT_PREFS);

  const [nlQuery, setNlQuery] = useState("");
  const [vehicleFilter, setVehicleFilter] = useState("all");
  const [womenOnlyFilter, setWomenOnlyFilter] = useState(false);
  const [freeOnlyFilter, setFreeOnlyFilter] = useState(false);

  const [selectedRide, setSelectedRide] = useState(null);
  const [userRoute, setUserRoute] = useState(null);
  const [activeRide, setActiveRide] = useState(null);
  const [liveGps, setLiveGps] = useState(null);
  const [rideHistory, setRideHistory] = useState([]);
  const [co2SavedKg, setCo2SavedKg] = useState(28.4);

  const [user, setUser] = useState(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [publishModalOpen, setPublishModalOpen] = useState(false);
  const [pendingAction, setPendingAction] = useState(null);
  const [statusBanner, setStatusBanner] = useState("");

  // Hydrate persistent IndexedDB state (user session, custom rides, bookings, preferences)
  useEffect(() => {
    async function hydrateFromDb() {
      const [sessionUser, customRides, prefs] = await Promise.all([
        db.getActiveSession(),
        db.getCustomRides(),
        db.getPreferences(DEFAULT_PREFS),
      ]);
      if (sessionUser) {
        setUser(sessionUser);
        const bookings = await db.getBookings(sessionUser.phone);
        setRideHistory(bookings);
      }
      if (customRides.length > 0) {
        setRides((prev) => {
          const existingIds = new Set(prev.map((r) => r.id));
          return [...customRides.filter((r) => !existingIds.has(r.id)), ...prev];
        });
      }
      if (prefs) setSavedPrefs(prefs);
    }
    hydrateFromDb();
  }, []);

  const navigate = (page) => {
    const safePage = VALID_PAGES.includes(page) ? page : "intracity";
    setActivePage(safePage);
    window.location.hash = safePage;
  };

  useEffect(() => {
    if (pickup) localStorage.setItem("rs_last_pickup", JSON.stringify(pickup));
  }, [pickup]);

  useEffect(() => {
    if (dropoff) localStorage.setItem("rs_last_dropoff", JSON.stringify(dropoff));
  }, [dropoff]);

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

      setSelectedRide({
        id: "live-car",
        polyline: route.polyline,
        originName: pickup.name,
        destName: dropoff.name,
      });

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
      setDropoff({ ...coords, name: "Selected Map Drop-off" });
      setClickMode("pickup");
    }
  };

  const handleNlSubmit = (e) => {
    e.preventDefault();
    if (!nlQuery.trim()) return;
    const parsed = parseNaturalLanguageRideLocal(nlQuery);
    setVehicleFilter(parsed.vehicleType);
    setWomenOnlyFilter(parsed.womenOnly);
    setFreeOnlyFilter(parsed.freeOnly);

    if (parsed.originPlace) {
      const orig = { lat: parsed.originPlace.lat, lng: parsed.originPlace.lng, name: parsed.originPlace.name };
      setPickup(orig);
      setCenter(orig);
    }
    if (parsed.destPlace) {
      const dest = { lat: parsed.destPlace.lat, lng: parsed.destPlace.lng, name: parsed.destPlace.name };
      setDropoff(dest);
      if (!parsed.originPlace) setCenter(dest);
    }

    if (parsed.intent === "offer") {
      handleOpenPublish();
    } else {
      setStatusBanner(
        `Searched: ${parsed.originPlace?.name || pickup.name} → ${
          parsed.destPlace?.name || dropoff.name
        } • ${parsed.vehicleType.toUpperCase()}`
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
    if (!pickup && !dropoff) return [];
    return rides
      .filter((r) => {
        if (r.id === "live-car" || r.id === "live-bike") return Boolean(pickup && dropoff);
        if (activePage === "intracity") return r.distanceKm <= 50;
        if (activePage === "intercity") return r.distanceKm > 35;
        return true;
      })
      .filter((r) => (vehicleFilter === "all" ? true : r.vehicleType === vehicleFilter))
      .filter((r) => (womenOnlyFilter ? r.womenOnly : true))
      .filter((r) => (freeOnlyFilter ? r.isFree : true))
      .map((r) => ({
        ...r,
        matchInfo: matchPassengerToPolyline(r.polyline, pickup, dropoff, corridorKm * 1000),
      }))
      .filter((r) => r.id === "live-car" || r.id === "live-bike" || r.matchInfo.matched);
  }, [rides, activePage, vehicleFilter, womenOnlyFilter, freeOnlyFilter, pickup, dropoff, corridorKm]);

  const handleOpenPublish = () => {
    if (!user?.kycVerified) {
      setPendingAction({ type: "publish" });
      setAuthModalOpen(true);
      setStatusBanner("Login or Register + KYC required before adding a ride.");
      return;
    }
    setPublishModalOpen(true);
  };

  const handleBookRide = async (ride) => {
    if (!user?.kycVerified) {
      setPendingAction({ type: "book", ride });
      setAuthModalOpen(true);
      setStatusBanner("Login or Register + KYC required before booking a ride.");
      return;
    }
    setActiveRide(ride);
    setSelectedRide(ride);
    await db.saveBooking(ride, user.phone);
    setRideHistory((prev) => [ride, ...prev]);
    setCo2SavedKg((prev) => prev + Number((ride.distanceKm * 0.14).toFixed(1)));
  };

  const handleLogout = async () => {
    await db.clearSession();
    setUser(null);
    setActiveRide(null);
    setRideHistory([]);
    setStatusBanner("Logged out. Please Login or Register to book or add rides.");
  };

  const shellClass =
    theme === "saffron"
      ? "bg-amber-50 text-amber-950"
      : theme === "forest"
      ? "bg-emerald-950 text-emerald-50"
      : isDark
      ? "bg-slate-950 text-slate-100"
      : "bg-slate-50 text-slate-900";
  const cardClass =
    theme === "saffron"
      ? "border-amber-200 bg-white text-amber-950 shadow-sm"
      : theme === "forest"
      ? "border-emerald-800 bg-emerald-900/60 text-emerald-50"
      : isDark
      ? "border-slate-800 bg-slate-900/75 text-slate-100"
      : "border-slate-200 bg-white text-slate-900 shadow-sm";

  const isRideFinderPage = activePage === "intracity" || activePage === "intercity";

  return (
    <div className={`min-h-screen flex flex-col transition-colors relative overflow-x-hidden ${shellClass}`}>
      {/* Motion Moving Background Orbs */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden z-0">
        <div className="animate-orb-1 absolute -top-24 -left-24 h-96 w-96 rounded-full bg-emerald-500/10 blur-3xl" />
        <div className="animate-orb-2 absolute bottom-0 -right-24 h-[28rem] w-[28rem] rounded-full bg-sky-500/10 blur-3xl" />
      </div>

      <div className="relative z-10 flex flex-col flex-1">
      <Navbar
        activePage={activePage}
        onNavigate={navigate}
        theme={theme}
        onChangeTheme={setTheme}
        lang={lang}
        onChangeLang={setLang}
        t={t}
        user={user}
        onOpenAuth={() => setAuthModalOpen(true)}
        onOpenPublish={handleOpenPublish}
        onLogout={handleLogout}
        co2SavedKg={co2SavedKg}
      />

      {activePage === "intro" && (
        <IntroPage
          isDark={isDark}
          onNavigate={navigate}
          onOpenAuth={() => setAuthModalOpen(true)}
          onOpenPublish={handleOpenPublish}
          user={user}
        />
      )}

      {activePage === "profile" && (
        <ProfilePage
          isDark={isDark}
          user={user}
          onOpenAuth={() => setAuthModalOpen(true)}
          onLogout={handleLogout}
          savedPrefs={savedPrefs}
          rideHistory={rideHistory}
          co2SavedKg={co2SavedKg}
        />
      )}

      {isRideFinderPage && (
        <main className="flex-1 grid grid-cols-1 lg:grid-cols-12 gap-4 p-4 max-w-[1440px] w-full mx-auto">
          {/* Map Column: Rendered first on mobile/tablet so map is immediately visible on any device */}
          <section className="order-1 lg:order-2 lg:col-span-7 flex flex-col gap-2">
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

            <div className={`rounded-2xl border overflow-hidden ${cardClass}`}>
              <LeafletMap
                center={center}
                userLocation={userLocation}
                pickup={pickup}
                dropoff={dropoff}
                userRoutePolyline={userRoute?.polyline}
                selectedRide={selectedRide}
                liveGps={liveGps}
                theme={isDark ? "dark" : "light"}
                onMapClick={handleMapClick}
              />
            </div>

            {userRoute && (
              <div className={`rounded-2xl border px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs ${cardClass}`}>
                <div>
                  <span className="font-bold text-emerald-500">{userRoute.distanceKm} km</span> •{" "}
                  <span className="font-semibold">{userRoute.durationMin} min</span>
                  {userRoute.streets?.length > 0 && (
                    <span className="opacity-75 ml-2">
                      Via {userRoute.streets.slice(0, 3).join(" → ")}
                    </span>
                  )}
                </div>
                <span className="rounded-lg bg-emerald-500/15 px-2 py-0.5 text-[11px] font-semibold text-emerald-500">
                  OSRM Live Corridor
                </span>
              </div>
            )}
          </section>

          {/* Controls & Ride List Column */}
          <section className="order-2 lg:order-1 lg:col-span-5 flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                {activePage === "intracity" ? (
                  <Car className="w-4 h-4 text-emerald-500" />
                ) : (
                  <Route className="w-4 h-4 text-sky-400" />
                )}
                <h2 className="text-sm font-extrabold uppercase tracking-wide">
                  {activePage === "intracity"
                    ? "Intracity & Village–Taluka Rides"
                    : "Intercity & Interstate Expressways"}
                </h2>
              </div>
              <button
                onClick={() => navigate(activePage === "intracity" ? "intercity" : "intracity")}
                className="text-xs font-semibold text-emerald-500 hover:underline"
              >
                Switch to {activePage === "intracity" ? "Intercity →" : "Intracity →"}
              </button>
            </div>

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
              pickupLabel={pickup?.name || ""}
              dropoffLabel={dropoff?.name || ""}
              corridorKm={corridorKm}
              onCorridorKmChange={setCorridorKm}
              onSelectPickup={(p) => {
                setPickup(p);
                setCenter(p);
              }}
              onSelectDropoff={(d) => setDropoff(d)}
              savedPrefs={savedPrefs}
              onSavePref={async (name) => {
                if (!name) return;
                const next = [
                  ...savedPrefs.slice(0, 3),
                  {
                    label: "Saved",
                    short: name.split(",")[0].slice(0, 10),
                    name,
                    lat: dropoff.lat,
                    lng: dropoff.lng,
                  },
                ];
                setSavedPrefs(next);
                await db.savePreferences(next);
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

            {/* Horizontal Scrolling Temple & Travel Cards */}
            <div className="space-y-1.5">
              <div className="text-[11px] font-semibold opacity-75">🛕 {t.templesTravel || "Temples & Travel"}</div>
              <div className="flex gap-2 overflow-x-auto snap-x snap-mandatory pb-1.5 no-scrollbar">
                {TEMPLE_SHORTCUTS.map((tpl) => (
                  <button
                    key={tpl.label}
                    type="button"
                    onClick={() => {
                      const dest = { name: tpl.name, lat: tpl.lat, lng: tpl.lng };
                      setDropoff(dest);
                      setCenter(dest);
                      setStatusBanner(`Destination set to ${tpl.name}`);
                    }}
                    className={`min-w-[140px] snap-start rounded-2xl border p-2.5 text-left transition hover:border-amber-500/60 ${cardClass}`}
                  >
                    <div className="text-xs font-bold text-amber-500 truncate">{tpl.label}</div>
                    <div className="text-[10px] opacity-65 truncate mt-0.5">{tpl.name}</div>
                  </button>
                ))}
              </div>
            </div>

            {statusBanner && (
              <div className="rounded-xl bg-sky-500/10 border border-sky-500/30 px-3 py-2 text-xs text-sky-400">
                {statusBanner}
              </div>
            )}

            {activeRide && (
              <ActiveRideSafety ride={activeRide} onEndRide={() => setActiveRide(null)} />
            )}

            {/* Ride List / Horizontal & Vertical Cards */}
            {matchedRides.length === 0 ? (
              <div className={`rounded-2xl border p-6 text-center text-xs opacity-75 backdrop-blur-md ${cardClass}`}>
                {t.typeLocationPrompt || "Type your Pickup & Drop-off locations above (or tap the map) to find live corridor rides."}
              </div>
            ) : (
            <div className="flex lg:flex-col gap-3 overflow-x-auto lg:overflow-x-visible lg:overflow-y-auto lg:max-h-[480px] snap-x snap-mandatory pb-2 lg:pr-1 no-scrollbar">
              {matchedRides.map((ride) => (
                <div
                  key={ride.id}
                  onClick={() => setSelectedRide(ride)}
                  className={`min-w-[290px] lg:min-w-0 snap-start cursor-pointer rounded-2xl border p-3.5 transition backdrop-blur-md ${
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
            )}
          </section>
        </main>
      )}

      <OtpKycModal
        open={authModalOpen}
        onClose={() => {
          setAuthModalOpen(false);
          setPendingAction(null);
        }}
        user={user}
        onAuthenticated={async (u) => {
          setUser(u);
          const bookings = await db.getBookings(u.phone);
          setRideHistory(bookings);
          setStatusBanner(`Verified as ${u.name} (${u.docType} + Live Selfie).`);
          if (pendingAction?.type === "publish") {
            setPublishModalOpen(true);
          } else if (pendingAction?.type === "book" && pendingAction.ride) {
            await db.saveBooking(pendingAction.ride, u.phone);
            setActiveRide(pendingAction.ride);
            setSelectedRide(pendingAction.ride);
            setRideHistory((prev) => [pendingAction.ride, ...prev]);
          }
          setPendingAction(null);
        }}
      />

      <PublishRideModal
        open={publishModalOpen}
        onClose={() => setPublishModalOpen(false)}
        user={user}
        onPublish={async (newRide) => {
          await db.saveRide(newRide);
          setRides((prev) => [newRide, ...prev]);
          setSelectedRide(newRide);
          setRideHistory((prev) => [newRide, ...prev]);
          setStatusBanner("Route published & saved to database!");
        }}
      />
      </div>
    </div>
  );
}
