import { useEffect, useMemo, useState } from "react";
import {
  MapPin,
  ShieldCheck,
  Car,
  Bike,
  LocateFixed,
  Moon,
  Navigation,
  SlidersHorizontal,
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
  haversineMeters,
  matchPassengerToPolyline,
} from "./utils/spatial";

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

  const [showFilters, setShowFilters] = useState(false);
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

  // Hydrate persistent IndexedDB state & auto-detect user GPS if permitted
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

    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          const loc = { lat: pos.coords.latitude, lng: pos.coords.longitude, name: "My GPS Location" };
          setUserLocation(loc);
          if (!localStorage.getItem("rs_last_pickup")) {
            setCenter(loc);
          }
        },
        () => {},
        { enableHighAccuracy: false, timeout: 4000 }
      );
    }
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

  // Sync OSRM street-level route & timing when both pickup and dropoff exist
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
          corridorTag: route.streets?.[0] ? `Via ${route.streets[0]}` : "OSRM Live",
          departureTime: `${timing.depStr} → ${timing.arrStr} (${route.durationMin}m)`,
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
          corridorTag: route.streets?.[1] ? `Via ${route.streets[1]}` : "OSRM Street",
          departureTime: `${timing.depStr} → ${timing.arrStr} (${route.durationMin}m)`,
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
    }
    syncRoute();
    return () => {
      cancelled = true;
    };
  }, [pickup, dropoff]);

  // Simulate live GPS telemetry along active ride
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
      setStatusBanner("Geolocation unavailable in this browser.");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const loc = { lat: pos.coords.latitude, lng: pos.coords.longitude, name: "My Live Location" };
        setUserLocation(loc);
        setPickup(loc);
        setCenter(loc);
        setStatusBanner("Showing rides nearest to your live GPS location.");
      },
      () => {
        setStatusBanner("Location permission denied. Type your city or village above.");
      },
      { enableHighAccuracy: true, timeout: 6000 }
    );
  };

  const handleMapClick = (coords) => {
    if (clickMode === "pickup") {
      setPickup({ ...coords, name: "Map Pickup Pin" });
      setClickMode("dropoff");
    } else {
      setDropoff({ ...coords, name: "Map Drop-off Pin" });
      setClickMode("pickup");
    }
  };

  // Suggest rides sorted by proximity to userLocation or pickup, or matched along corridor
  const referencePoint = userLocation || pickup;
  const matchedRides = useMemo(() => {
    if (!referencePoint && !dropoff) return [];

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
      .map((r) => {
        const startPt = r.polyline?.[0];
        const distFromUserKm =
          referencePoint && startPt
            ? Number((haversineMeters(referencePoint, startPt) / 1000).toFixed(1))
            : null;
        const matchInfo =
          pickup && dropoff
            ? matchPassengerToPolyline(r.polyline, pickup, dropoff, corridorKm * 1000)
            : { matched: true, overlapPct: 90 };
        return { ...r, distFromUserKm, matchInfo };
      })
      .filter((r) => {
        if (r.id === "live-car" || r.id === "live-bike") return true;
        if (pickup && dropoff) return r.matchInfo.matched;
        // When only userLocation or pickup is known, suggest rides near the user (within 60 km)
        return r.distFromUserKm !== null ? r.distFromUserKm <= 60 : true;
      })
      .sort((a, b) => (a.distFromUserKm ?? 999) - (b.distFromUserKm ?? 999));
  }, [rides, activePage, vehicleFilter, womenOnlyFilter, freeOnlyFilter, pickup, dropoff, referencePoint, corridorKm]);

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
    setStatusBanner("Logged out.");
  };

  const shellClass =
    theme === "saffron"
      ? "bg-amber-50/70 text-amber-950"
      : theme === "forest"
      ? "bg-emerald-950 text-emerald-50"
      : isDark
      ? "bg-slate-950 text-slate-100"
      : "bg-slate-50 text-slate-900";
  const cardClass =
    theme === "saffron"
      ? "border-amber-200/80 bg-white/90 text-amber-950 shadow-sm"
      : theme === "forest"
      ? "border-emerald-800/70 bg-emerald-900/50 text-emerald-50"
      : isDark
      ? "border-slate-800/80 bg-slate-900/60 text-slate-100"
      : "border-slate-200/90 bg-white/90 text-slate-900 shadow-sm";

  const isRideFinderPage = activePage === "intracity" || activePage === "intercity";

  return (
    <div className={`min-h-screen flex flex-col transition-colors relative overflow-x-hidden ${shellClass}`}>
      {/* Subtle Cooling Moving Background */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden z-0">
        <div className="animate-orb-1 absolute -top-24 -left-24 h-96 w-96 rounded-full bg-emerald-500/8 blur-3xl" />
        <div className="animate-orb-2 absolute bottom-0 -right-24 h-[28rem] w-[28rem] rounded-full bg-sky-500/8 blur-3xl" />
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
          <main className="flex-1 grid grid-cols-1 lg:grid-cols-12 gap-6 p-4 sm:p-6 max-w-[1440px] w-full mx-auto">
            {/* Map Column */}
            <section className="order-1 lg:order-2 lg:col-span-7 flex flex-col gap-3">
              <div className={`flex flex-wrap items-center justify-between gap-2 rounded-2xl border px-4 py-2.5 backdrop-blur-md ${cardClass}`}>
                <div className="flex items-center gap-2 text-xs">
                  <MapPin className="w-4 h-4 text-emerald-500" />
                  <span className="opacity-75">
                    {t.tapMapHint}: <strong className="uppercase text-emerald-500">{clickMode}</strong>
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
                      }
                    }}
                    className={`rounded-xl border px-2.5 py-1.5 text-xs outline-none ${isDark ? "border-slate-700 bg-slate-950 text-white" : "border-slate-200 bg-slate-50 text-slate-900"}`}
                  >
                    <option value="">Jump to District / Temple...</option>
                    {MAHARASHTRA_PLACES.map((c) => (
                      <option key={`${c.name}-${c.district}`} value={c.name}>
                        {c.name} ({c.district})
                      </option>
                    ))}
                  </select>

                  <button
                    onClick={handleUseMyLocation}
                    className="flex items-center gap-1.5 rounded-xl bg-sky-500/15 border border-sky-500/35 px-3 py-1.5 text-xs font-semibold text-sky-400 hover:bg-sky-500/25 transition"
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
                <div className={`rounded-2xl border px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs backdrop-blur-md ${cardClass}`}>
                  <div>
                    <span className="font-bold text-emerald-500">{userRoute.distanceKm} km</span> •{" "}
                    <span className="font-semibold">{userRoute.durationMin} min</span>
                    {userRoute.streets?.length > 0 && (
                      <span className="opacity-70 ml-2">
                        Via {userRoute.streets.slice(0, 3).join(" → ")}
                      </span>
                    )}
                  </div>
                  <span className="rounded-lg bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-500">
                    OSRM Live Route
                  </span>
                </div>
              )}
            </section>

            {/* Minimal Controls & Nearby Rides Column */}
            <section className="order-2 lg:order-1 lg:col-span-5 flex flex-col gap-4">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-bold tracking-tight">
                  {activePage === "intracity" ? "Intracity & Local" : "Intercity & Temples"}
                </h2>
                <button
                  onClick={() => setShowFilters(!showFilters)}
                  className={`flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium transition ${cardClass}`}
                >
                  <SlidersHorizontal className="w-3.5 h-3.5" />
                  {showFilters ? "Hide Filters" : "Filters & Temples"}
                </button>
              </div>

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

              {showFilters && (
                <div className="space-y-3">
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

                  {/* Horizontal Scrolling Temple Cards */}
                  <div className="flex gap-2 overflow-x-auto snap-x snap-mandatory pb-1.5 no-scrollbar">
                    {TEMPLE_SHORTCUTS.map((tpl) => (
                      <button
                        key={tpl.label}
                        type="button"
                        onClick={() => {
                          const dest = { name: tpl.name, lat: tpl.lat, lng: tpl.lng };
                          setDropoff(dest);
                          setCenter(dest);
                        }}
                        className={`min-w-[140px] snap-start rounded-2xl border p-2.5 text-left transition hover:border-amber-500/60 ${cardClass}`}
                      >
                        <div className="text-xs font-bold text-amber-500 truncate">🛕 {tpl.label}</div>
                        <div className="text-[10px] opacity-65 truncate mt-0.5">{tpl.name}</div>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {statusBanner && (
                <div className="rounded-xl bg-sky-500/10 border border-sky-500/25 px-3.5 py-2 text-xs text-sky-400">
                  {statusBanner}
                </div>
              )}

              {activeRide && (
                <ActiveRideSafety ride={activeRide} onEndRide={() => setActiveRide(null)} />
              )}

              {/* Nearby / Matched Ride Cards */}
              {matchedRides.length === 0 ? (
                <div className={`rounded-2xl border p-6 text-center text-xs opacity-70 backdrop-blur-md space-y-2 ${cardClass}`}>
                  <p>{t.typeLocationPrompt}</p>
                  <button
                    onClick={handleUseMyLocation}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-sky-500/15 border border-sky-500/35 px-3.5 py-2 text-xs font-semibold text-sky-400 hover:bg-sky-500/25"
                  >
                    <LocateFixed className="w-3.5 h-3.5" /> Find Rides Near My Location
                  </button>
                </div>
              ) : (
                <div className="flex lg:flex-col gap-3 overflow-x-auto lg:overflow-x-visible lg:overflow-y-auto lg:max-h-[460px] snap-x snap-mandatory pb-2 lg:pr-1 no-scrollbar">
                  {matchedRides.map((ride) => (
                    <div
                      key={ride.id}
                      onClick={() => setSelectedRide(ride)}
                      className={`min-w-[290px] lg:min-w-0 snap-start cursor-pointer rounded-2xl border p-4 transition backdrop-blur-md ${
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
                            {ride.distFromUserKm !== null && (
                              <span className="rounded-full bg-sky-500/15 px-2 py-0.5 text-[10px] font-semibold text-sky-400">
                                {ride.distFromUserKm} km away
                              </span>
                            )}
                          </div>
                          <p className="text-xs opacity-70 mt-1">
                            {ride.vehicleType === "bike" ? "🏍️" : "🚗"} {ride.vehicleModel} •{" "}
                            {ride.departureTime}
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
                              <div className="text-[10px] opacity-55 line-through">
                                ₹{ride.commercialFareInr}
                              </div>
                            </>
                          )}
                        </div>
                      </div>

                      <div className="mt-3 flex items-center justify-between text-xs border-t border-slate-500/15 pt-2.5">
                        <div className="truncate max-w-[65%] opacity-85">
                          <span className="text-emerald-500 font-medium">{ride.originName}</span> →{" "}
                          <span>{ride.destName}</span>
                        </div>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            handleBookRide(ride);
                          }}
                          className="rounded-xl bg-emerald-500 px-3.5 py-1.5 text-xs font-semibold text-slate-950 hover:bg-emerald-400 transition"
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
            setStatusBanner(`Verified as ${u.name}.`);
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
            setStatusBanner("Route published & saved!");
          }}
        />
      </div>
    </div>
  );
}
