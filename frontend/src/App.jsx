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
import { MAHARASHTRA_PLACES, MAHARASHTRA_SEED_RIDES } from "./data/maharashtraGeo";
import { TRANSLATIONS } from "./i18n/translations";
import { db } from "./utils/database";
import { fetchOsrmRoute, haversineMeters, matchPassengerToPolyline } from "./utils/spatial";
import { generateModeSpecificAreaRides, generateVariedCorridorRides } from "./utils/rideGenerator";
import { parseNaturalLanguageRideLocal } from "./utils/mlInference";

const DEFAULT_PREFS = [
  { label: "Home", short: "Pune", name: "Shivajinagar, Pune", lat: 18.5308, lng: 73.8475 },
  { label: "Work", short: "BKC", name: "Bandra Kurla Complex (BKC)", lat: 19.0653, lng: 72.8682 },
  { label: "Village", short: "Baramati", name: "Baramati", lat: 18.1517, lng: 74.5768 },
];

const VALID_PAGES = ["intro", "intracity", "intercity", "profile"];

function readStoredLoc(key) {
  try {
    return JSON.parse(localStorage.getItem(key) || "null");
  } catch {
    return null;
  }
}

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
  const [userLocation, setUserLocation] = useState(null);

  // Separate persistent search states for Intracity vs Intercity
  const [intraPickup, setIntraPickup] = useState(() => readStoredLoc("rs_intra_pickup"));
  const [intraDropoff, setIntraDropoff] = useState(() => readStoredLoc("rs_intra_dropoff"));
  const [interPickup, setInterPickup] = useState(() => readStoredLoc("rs_inter_pickup"));
  const [interDropoff, setInterDropoff] = useState(() => readStoredLoc("rs_inter_dropoff"));

  const isIntercityMode = activePage === "intercity";
  const pickup = isIntercityMode ? interPickup : intraPickup;
  const dropoff = isIntercityMode ? interDropoff : intraDropoff;

  const setPickup = (val) => {
    if (isIntercityMode) setInterPickup(val);
    else setIntraPickup(val);
  };
  const setDropoff = (val) => {
    if (isIntercityMode) setInterDropoff(val);
    else setIntraDropoff(val);
  };

  const [center, setCenter] = useState(() => {
    const saved = readStoredLoc(activePage === "intercity" ? "rs_inter_pickup" : "rs_intra_pickup");
    return saved || { name: "Maharashtra", lat: 19.076, lng: 74.5 };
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

  // Sync document lang & title for full i18n
  useEffect(() => {
    localStorage.setItem("rs_lang", lang);
    document.documentElement.lang = lang;
    document.title = t.siteTitle;
  }, [lang, t.siteTitle]);

  useEffect(() => {
    localStorage.setItem("rs_theme", theme);
  }, [theme]);

  // Persist separate Intracity and Intercity locations
  useEffect(() => {
    if (intraPickup) localStorage.setItem("rs_intra_pickup", JSON.stringify(intraPickup));
  }, [intraPickup]);
  useEffect(() => {
    if (intraDropoff) localStorage.setItem("rs_intra_dropoff", JSON.stringify(intraDropoff));
  }, [intraDropoff]);
  useEffect(() => {
    if (interPickup) localStorage.setItem("rs_inter_pickup", JSON.stringify(interPickup));
  }, [interPickup]);
  useEffect(() => {
    if (interDropoff) localStorage.setItem("rs_inter_dropoff", JSON.stringify(interDropoff));
  }, [interDropoff]);

  // Find nearest Maharashtra city name for any live GPS coordinates
  const resolveNearestCity = async (lat, lng) => {
    try {
      const res = await fetch(
        `https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lng}&zoom=10`
      );
      if (res.ok) {
        const d = await res.json();
        const city =
          d?.address?.city || d?.address?.town || d?.address?.state_district || d?.address?.county;
        if (city) return city;
      }
    } catch {}
    const nearest = [...MAHARASHTRA_PLACES].sort(
      (a, b) => haversineMeters({ lat, lng }, a) - haversineMeters({ lat, lng }, b)
    )[0];
    return nearest?.district || "Maharashtra";
  };

  // Hydrate persistent IndexedDB state & auto-detect live GPS location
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
        async (pos) => {
          const lat = pos.coords.latitude;
          const lng = pos.coords.longitude;
          const cityName = await resolveNearestCity(lat, lng);
          const liveLoc = { lat, lng, name: cityName };
          setUserLocation(liveLoc);
          if (!readStoredLoc("rs_intra_pickup")) setIntraPickup(liveLoc);
          if (!readStoredLoc("rs_inter_pickup")) setInterPickup(liveLoc);
          setCenter(liveLoc);
        },
        () => {},
        { enableHighAccuracy: false, timeout: 4500 }
      );
    }
  }, []);

  const navigate = (page) => {
    const safePage = VALID_PAGES.includes(page) ? page : "intracity";
    setActivePage(safePage);
    window.location.hash = safePage;
    setUserRoute(null);
    setSelectedRide(null);
    if (safePage === "intercity") {
      // Inside City mode: anchor on user's current city / live GPS
      const targetCity = interPickup || userLocation || intraPickup || { name: "Shivajinagar, Pune", lat: 18.5308, lng: 73.8475 };
      setCenter(targetCity);
      if (!interPickup) setInterPickup(targetCity);
    } else if (safePage === "intracity") {
      // City <-> Taluka/Other City mode: anchor on user's live city / regional pickup
      const targetCity = intraPickup || userLocation || interPickup || { name: "Shivajinagar, Pune", lat: 18.5308, lng: 73.8475 };
      setCenter(targetCity);
      if (!intraPickup) setIntraPickup(targetCity);
    }
  };

  // Sync OSRM street-level route & varied riders when both pickup and dropoff exist in active mode
  useEffect(() => {
    let cancelled = false;
    async function syncRoute() {
      if (!pickup || !dropoff) {
        setUserRoute(null);
        return;
      }
      const route = await fetchOsrmRoute(pickup, dropoff);
      if (cancelled) return;
      setUserRoute(route);
      const dynamicRides = generateVariedCorridorRides({ pickup, dropoff, route, count: 4 });

      setRides((prev) => {
        const base = prev.filter((r) => !r.isDynamic);
        return [...dynamicRides, ...base];
      });

      if (dynamicRides[0]) {
        setSelectedRide(dynamicRides[0]);
      }
    }
    syncRoute();
    return () => {
      cancelled = true;
    };
  }, [pickup, dropoff, activePage]);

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
    if (!navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        const cityName = await resolveNearestCity(lat, lng);
        const loc = { lat, lng, name: cityName };
        setUserLocation(loc);
        setPickup(loc);
        setCenter(loc);
        setStatusBanner(`${t.liveGps}: ${cityName}`);
      },
      () => {},
      { enableHighAccuracy: true, timeout: 6000 }
    );
  };

  const handleMapClick = (coords) => {
    if (clickMode === "pickup") {
      setPickup({ ...coords, name: `${t.pickupWord} (${coords.lat.toFixed(3)}, ${coords.lng.toFixed(3)})` });
      setClickMode("dropoff");
    } else {
      setDropoff({ ...coords, name: `${t.dropoffWord} (${coords.lat.toFixed(3)}, ${coords.lng.toFixed(3)})` });
      setClickMode("pickup");
    }
  };

  const handleNlCommand = (queryText) => {
    const parsed = parseNaturalLanguageRideLocal(queryText);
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
    }
  };

  const handleVoiceInput = (onTranscript) => {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) return;
    const rec = new SpeechRecognition();
    rec.lang = lang === "mr" ? "mr-IN" : lang === "hi" ? "hi-IN" : "en-IN";
    rec.onresult = (event) => {
      const text = event.results[0][0].transcript;
      if (onTranscript) onTranscript(text);
      handleNlCommand(text);
    };
    rec.start();
  };

  // Mode-aware route & ride matching:
  // - "intracity" = City <-> Taluka / Other City (regional highway routes > 24 km)
  // - "intercity" = Inside City (local urban routes <= 30 km)
  const referencePoint = pickup || userLocation || (dropoff ? dropoff : null);
  const matchedRides = useMemo(() => {
    if (!referencePoint && !dropoff) return [];

    const hasFullRoute = Boolean(pickup && dropoff);
    const generatorMode = activePage === "intercity" ? "inside_city" : "city_to_city";
    const areaRides = !hasFullRoute && referencePoint
      ? generateModeSpecificAreaRides(referencePoint, generatorMode, 5)
      : [];

    const sourceList = hasFullRoute
      ? rides
      : [...areaRides, ...rides.filter((r) => r.isUserPublished)];

    return sourceList
      .filter((r) => {
        if (activePage === "intracity") return r.distanceKm >= 20;
        if (activePage === "intercity") return r.distanceKm <= 35;
        return true;
      })
      .filter((r) => (vehicleFilter === "all" ? true : r.vehicleType === vehicleFilter))
      .filter((r) => (womenOnlyFilter ? r.womenOnly : true))
      .filter((r) => (freeOnlyFilter ? r.isFree : true))
      .map((r) => {
        const startPt = r.polyline?.[0];
        const endPt = r.polyline?.[r.polyline.length - 1];
        const distFromUserKm =
          referencePoint && startPt
            ? Number((haversineMeters(referencePoint, startPt) / 1000).toFixed(1))
            : null;
        const distEndFromRefKm =
          referencePoint && endPt
            ? Number((haversineMeters(referencePoint, endPt) / 1000).toFixed(1))
            : Infinity;
        const matchInfo =
          pickup && dropoff
            ? matchPassengerToPolyline(r.polyline, pickup, dropoff, corridorKm * 1000)
            : { matched: true, overlapPct: 90 };
        return { ...r, distFromUserKm, distEndFromRefKm, matchInfo };
      })
      .filter((r) => {
        if (r.isDynamic) return true;
        if (pickup && dropoff) return r.matchInfo.matched;
        return Math.min(r.distFromUserKm ?? Infinity, r.distEndFromRefKm ?? Infinity) <= 45;
      })
      .sort((a, b) => (a.distFromUserKm ?? 999) - (b.distFromUserKm ?? 999));
  }, [rides, activePage, vehicleFilter, womenOnlyFilter, freeOnlyFilter, pickup, dropoff, referencePoint, corridorKm]);

  // Automatically draw the top route on the Leaflet map when switching modes or when rides load
  useEffect(() => {
    if (!selectedRide && matchedRides.length > 0 && (activePage === "intracity" || activePage === "intercity")) {
      setSelectedRide(matchedRides[0]);
    }
  }, [matchedRides, selectedRide, activePage]);

  // When user clicks any ride card, fetch its real OSRM street/highway polyline and show its distinct going route on the map
  const handleSelectRide = async (ride) => {
    setSelectedRide(ride);
    const pts = ride.polyline;
    if (pts && pts.length >= 2 && pts.length <= 5) {
      const osrm = await fetchOsrmRoute(pts[0], pts[pts.length - 1]);
      if (osrm?.polyline?.length > 2) {
        setSelectedRide({ ...ride, polyline: osrm.polyline });
      }
    }
  };

  const handleOpenPublish = () => {
    if (!user?.kycVerified) {
      setPendingAction({ type: "publish" });
      setAuthModalOpen(true);
      return;
    }
    setPublishModalOpen(true);
  };

  const handleBookRide = async (ride) => {
    if (!user?.kycVerified) {
      setPendingAction({ type: "book", ride });
      setAuthModalOpen(true);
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
            t={t}
            isDark={isDark}
            onNavigate={navigate}
            onOpenAuth={() => setAuthModalOpen(true)}
            onOpenPublish={handleOpenPublish}
            user={user}
          />
        )}

        {activePage === "profile" && (
          <ProfilePage
            t={t}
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
                    {t.tapMapHint}:{" "}
                    <strong className="uppercase text-emerald-500">
                      {clickMode === "pickup" ? t.pickupWord : t.dropoffWord}
                    </strong>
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
                    <option value="">{t.jumpToPlace}</option>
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
                      <Navigation className="w-3 h-3" /> {t.liveGps}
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
                    <span className="font-bold text-emerald-500">
                      {userRoute.distanceKm} {t.kmUnit}
                    </span>{" "}
                    •{" "}
                    <span className="font-semibold">
                      {userRoute.durationMin} {t.minUnit}
                    </span>
                    {userRoute.streets?.length > 0 && (
                      <span className="opacity-70 ml-2">
                        {t.viaPrefix} {userRoute.streets.slice(0, 3).join(" → ")}
                      </span>
                    )}
                  </div>
                  <span className="rounded-lg bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-500">
                    {t.osrmLiveRoute}
                  </span>
                </div>
              )}
            </section>

            {/* Minimal Controls & Nearby Rides Column */}
            <section className="order-2 lg:order-1 lg:col-span-5 flex flex-col gap-4">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-bold tracking-tight">
                  {isIntercityMode ? t.intercityHeading : t.intracityHeading}
                </h2>
                <button
                  onClick={() => setShowFilters(!showFilters)}
                  className={`flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium transition ${cardClass}`}
                >
                  <SlidersHorizontal className="w-3.5 h-3.5" />
                  {showFilters ? t.hideFilters : t.showFilters}
                </button>
              </div>

              <LocationSearchPanel
                t={t}
                mode={isIntercityMode ? "intercity" : "intracity"}
                isDark={isDark}
                userLocation={userLocation}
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
                onNlCommand={handleNlCommand}
                onVoiceInput={handleVoiceInput}
                onSavePref={async (name) => {
                  if (!name || !dropoff) return;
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
                )}

              {statusBanner && (
                <div className="rounded-xl bg-sky-500/10 border border-sky-500/25 px-3.5 py-2 text-xs text-sky-400">
                  {statusBanner}
                </div>
              )}

              {activeRide && (
                <ActiveRideSafety
                  t={t}
                  ride={activeRide}
                  guardianPhone={user?.guardianPhone}
                  onEndRide={() => {
                    const savedAmt = Math.max(0, (activeRide.commercialFareInr || 0) - (activeRide.priceInr || 0));
                    const co2 = Number((activeRide.distanceKm * 0.14).toFixed(1));
                    setStatusBanner(`✓ ₹${savedAmt} • ${co2} kg ${t.co2Saved}`);
                    setActiveRide(null);
                  }}
                />
              )}

              {matchedRides.length === 0 ? (
                <div className={`rounded-2xl border p-6 text-center text-xs opacity-70 backdrop-blur-md space-y-2 ${cardClass}`}>
                  <p>{t.typeLocationPrompt}</p>
                  <button
                    onClick={handleUseMyLocation}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-sky-500/15 border border-sky-500/35 px-3.5 py-2 text-xs font-semibold text-sky-400 hover:bg-sky-500/25"
                  >
                    <LocateFixed className="w-3.5 h-3.5" /> {t.findNearMe}
                  </button>
                </div>
              ) : (
                <div className="flex lg:flex-col gap-3 overflow-x-auto lg:overflow-x-visible lg:overflow-y-auto lg:max-h-[460px] snap-x snap-mandatory pb-2 lg:pr-1 no-scrollbar">
                  {matchedRides.map((ride) => (
                    <div
                      key={ride.id}
                      onClick={() => handleSelectRide(ride)}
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
                                {ride.distFromUserKm} {t.awaySuffix}
                              </span>
                            )}
                            {pickup && dropoff && ride.matchInfo?.overlapPct > 0 && (
                              <span className="rounded-full bg-emerald-500/10 px-2 py-0.5 text-[10px] font-medium text-emerald-400">
                                {ride.matchInfo.overlapPct}{t.matchSuffix}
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
          t={t}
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
            setStatusBanner(`${t.verified}: ${u.name}`);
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
          t={t}
          open={publishModalOpen}
          onClose={() => setPublishModalOpen(false)}
          user={user}
          currentPickup={pickup}
          currentDropoff={dropoff}
          onPublish={async (newRide) => {
            await db.saveRide(newRide);
            setRides((prev) => [newRide, ...prev]);
            setSelectedRide(newRide);
            setRideHistory((prev) => [newRide, ...prev]);
          }}
        />
      </div>
    </div>
  );
}
