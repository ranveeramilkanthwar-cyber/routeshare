import { useMemo, useState } from "react";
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
  UserCheck,
} from "lucide-react";
import LeafletMap from "./components/LeafletMap";
import OtpKycModal from "./components/OtpKycModal";
import PublishRideModal from "./components/PublishRideModal";
import ActiveRideSafety from "./components/ActiveRideSafety";
import { CITY_PRESETS, SEED_RIDES } from "./data/seedRides";
import { fetchOsrmRoute, matchPassengerToPolyline } from "./utils/spatial";
import { parseNaturalLanguageRideLocal } from "./utils/mlInference";

export default function App() {
  const [rides, setRides] = useState(SEED_RIDES);
  const [center, setCenter] = useState(CITY_PRESETS[0]);
  const [userLocation, setUserLocation] = useState(null);
  const [pickup, setPickup] = useState({ lat: 12.9784, lng: 77.6408 });
  const [dropoff, setDropoff] = useState({ lat: 12.8452, lng: 77.6602 });
  const [clickMode, setClickMode] = useState("pickup"); // 'pickup' | 'dropoff'

  const [nlQuery, setNlQuery] = useState("");
  const [vehicleFilter, setVehicleFilter] = useState("all");
  const [womenOnlyFilter, setWomenOnlyFilter] = useState(false);
  const [freeOnlyFilter, setFreeOnlyFilter] = useState(false);

  const [selectedRide, setSelectedRide] = useState(SEED_RIDES[0]);
  const [activeRide, setActiveRide] = useState(null);
  const [user, setUser] = useState(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [publishModalOpen, setPublishModalOpen] = useState(false);
  const [statusBanner, setStatusBanner] = useState("");

  const handleUseMyLocation = () => {
    if (!navigator.geolocation) {
      setStatusBanner("Geolocation not supported; using Bengaluru center.");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const loc = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        setUserLocation(loc);
        setPickup(loc);
        setCenter(loc);
        setStatusBanner("Live GPS location locked for pickup & corridor matching.");
      },
      () => {
        const fallback = { lat: 12.9716, lng: 77.5946 };
        setUserLocation(fallback);
        setPickup(fallback);
        setStatusBanner("GPS permission denied; using Bengaluru city center.");
      },
      { enableHighAccuracy: true, timeout: 6000 }
    );
  };

  const handleMapClick = async (coords) => {
    if (clickMode === "pickup") {
      setPickup(coords);
      setClickMode("dropoff");
      setStatusBanner("Pickup pin set! Now tap the map to set Drop-off.");
    } else {
      setDropoff(coords);
      setClickMode("pickup");
      const route = await fetchOsrmRoute(pickup, coords);
      setStatusBanner(
        `OSRM Route computed: ${route.distanceKm} km (~${route.durationMin} min).`
      );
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
      setPublishModalOpen(true);
    } else {
      setStatusBanner(
        `AI Ride Bar: ${parsed.vehicleType.toUpperCase()} • ${
          parsed.womenOnly ? "Women-Only • " : ""
        }Leaving in ${parsed.departureMins}m`
      );
    }
  };

  const handleVoiceInput = () => {
    const SpeechRecognition =
      window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      setStatusBanner("Voice input unavailable in this browser; type your ride request.");
      return;
    }
    const rec = new SpeechRecognition();
    rec.lang = "en-IN";
    rec.onresult = (event) => {
      const transcript = event.results[0][0].transcript;
      setNlQuery(transcript);
    };
    rec.start();
  };

  const matchedRides = useMemo(() => {
    return rides
      .filter((r) => (vehicleFilter === "all" ? true : r.vehicleType === vehicleFilter))
      .filter((r) => (womenOnlyFilter ? r.womenOnly : true))
      .filter((r) => (freeOnlyFilter ? r.isFree : true))
      .map((r) => ({
        ...r,
        matchInfo: matchPassengerToPolyline(r.polyline, pickup, dropoff, 12000),
      }));
  }, [rides, vehicleFilter, womenOnlyFilter, freeOnlyFilter, pickup, dropoff]);

  const handleBookRide = (ride) => {
    if (!user?.kycVerified) {
      setAuthModalOpen(true);
      setStatusBanner("Complete OTP + Dual-Sided KYC to board a verified ride.");
      return;
    }
    setActiveRide(ride);
    setSelectedRide(ride);
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col">
      {/* Top Navbar */}
      <header className="border-b border-slate-800/80 bg-slate-900/80 backdrop-blur px-4 py-3 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="h-9 w-9 rounded-xl bg-emerald-500/15 border border-emerald-500/40 flex items-center justify-center text-emerald-400 font-black">
            RS
          </div>
          <div>
            <h1 className="text-sm sm:text-base font-bold tracking-tight text-white">
              RouteShare <span className="text-emerald-400 text-xs font-semibold">24/7</span>
            </h1>
            <p className="text-[11px] text-slate-400 hidden sm:block">
              Peer-to-Peer Intracity & Intercity Carpooling • Bikepooling
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <div className="hidden md:flex items-center gap-1.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 px-3 py-1.5 text-xs text-emerald-300">
            <Leaf className="w-3.5 h-3.5" /> 14.2 kg CO₂ Saved
          </div>

          <button
            onClick={() => setPublishModalOpen(true)}
            className="flex items-center gap-1 rounded-xl bg-emerald-500 px-3 py-2 text-xs font-semibold text-slate-950 hover:bg-emerald-400 transition"
          >
            <Plus className="w-4 h-4" /> Offer Seat
          </button>

          <button
            onClick={() => setAuthModalOpen(true)}
            className="flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-medium text-slate-200 hover:border-slate-500"
          >
            {user?.kycVerified ? (
              <>
                <UserCheck className="w-4 h-4 text-emerald-400" /> {user.name.split(" ")[0]}
              </>
            ) : (
              <>
                <ShieldCheck className="w-4 h-4 text-sky-400" /> OTP / KYC
              </>
            )}
          </button>
        </div>
      </header>

      {/* Main Content Grid */}
      <main className="flex-1 grid grid-cols-1 lg:grid-cols-12 gap-4 p-4 max-w-7xl w-full mx-auto">
        {/* Left Column: NL Search + Filters + Ride Cards */}
        <section className="lg:col-span-5 flex flex-col gap-3">
          {/* Natural-Language & Voice Ride Bar */}
          <form
            onSubmit={handleNlSubmit}
            className="flex items-center gap-2 rounded-2xl border border-slate-800 bg-slate-900 p-2 shadow-lg"
          >
            <Sparkles className="w-4 h-4 text-emerald-400 ml-2 shrink-0" />
            <input
              value={nlQuery}
              onChange={(e) => setNlQuery(e.target.value)}
              placeholder='Try: "Leaving college in 15 min, 1 spare bike seat"'
              className="w-full bg-transparent text-xs sm:text-sm text-white placeholder:text-slate-500 outline-none"
            />
            <button
              type="button"
              onClick={handleVoiceInput}
              title="Voice Ride Input"
              className="p-2 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800"
            >
              <Mic className="w-4 h-4" />
            </button>
            <button
              type="submit"
              className="rounded-xl bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-emerald-400"
            >
              Match
            </button>
          </form>

          {/* Filter Chips */}
          <div className="flex flex-wrap items-center gap-1.5">
            {[
              { id: "all", label: "All Rides" },
              { id: "car", label: "Car", icon: Car },
              { id: "bike", label: "Bike", icon: Bike },
            ].map((chip) => (
              <button
                key={chip.id}
                onClick={() => setVehicleFilter(chip.id)}
                className={`flex items-center gap-1 rounded-full px-3 py-1.5 text-xs font-medium border transition ${
                  vehicleFilter === chip.id
                    ? "bg-emerald-500/20 border-emerald-500 text-emerald-300"
                    : "bg-slate-900 border-slate-800 text-slate-400 hover:text-white"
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
                  ? "bg-pink-500/20 border-pink-500 text-pink-300"
                  : "bg-slate-900 border-slate-800 text-slate-400 hover:text-white"
              }`}
            >
              <Moon className="w-3.5 h-3.5" /> Women-Only
            </button>

            <button
              onClick={() => setFreeOnlyFilter(!freeOnlyFilter)}
              className={`rounded-full px-3 py-1.5 text-xs font-medium border transition ${
                freeOnlyFilter
                  ? "bg-sky-500/20 border-sky-500 text-sky-300"
                  : "bg-slate-900 border-slate-800 text-slate-400 hover:text-white"
              }`}
            >
              Free Community
            </button>
          </div>

          {statusBanner && (
            <div className="rounded-xl bg-sky-500/10 border border-sky-500/30 px-3 py-2 text-xs text-sky-300">
              {statusBanner}
            </div>
          )}

          {/* Active Ride & Night Safety Guardian */}
          {activeRide && (
            <ActiveRideSafety
              ride={activeRide}
              onEndRide={() => setActiveRide(null)}
            />
          )}

          {/* Matched Rides List */}
          <div className="space-y-2.5 overflow-y-auto max-h-[540px] pr-1">
            {matchedRides.map((ride) => (
              <div
                key={ride.id}
                onClick={() => setSelectedRide(ride)}
                className={`cursor-pointer rounded-2xl border p-4 transition ${
                  selectedRide?.id === ride.id
                    ? "border-emerald-500/70 bg-slate-900"
                    : "border-slate-800 bg-slate-900/60 hover:border-slate-700"
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-1.5">
                      <span className="text-sm font-bold text-white">{ride.driverName}</span>
                      <span className="inline-flex items-center gap-0.5 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                        <ShieldCheck className="w-3 h-3" /> KYC + Selfie
                      </span>
                      {ride.womenOnly && (
                        <span className="rounded-full bg-pink-500/15 px-2 py-0.5 text-[10px] font-semibold text-pink-300">
                          Women-Only
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-400 mt-0.5">
                      {ride.vehicleType === "bike" ? "🏍️" : "🚗"} {ride.vehicleModel} •{" "}
                      {ride.departureTime} • {ride.seatsAvailable} seat(s)
                    </p>
                  </div>

                  <div className="text-right">
                    {ride.isFree ? (
                      <span className="text-sm font-extrabold text-sky-400">FREE</span>
                    ) : (
                      <>
                        <div className="text-base font-extrabold text-emerald-400">
                          ₹{ride.priceInr}
                        </div>
                        <div className="text-[10px] text-slate-500 line-through">
                          Cab ₹{ride.commercialFareInr}
                        </div>
                      </>
                    )}
                  </div>
                </div>

                <div className="mt-3 flex items-center justify-between text-xs text-slate-300 border-t border-slate-800/80 pt-2.5">
                  <div className="truncate max-w-[68%]">
                    <span className="text-emerald-400 font-medium">{ride.originName}</span> →{" "}
                    <span>{ride.destName}</span>
                  </div>
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      handleBookRide(ride);
                    }}
                    className="rounded-xl bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-emerald-400"
                  >
                    Request Seat
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Right Column: Interactive Leaflet Map */}
        <section className="lg:col-span-7 flex flex-col gap-2 min-h-[420px] lg:min-h-[640px]">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-800 bg-slate-900 px-3 py-2">
            <div className="flex items-center gap-2 text-xs text-slate-300">
              <MapPin className="w-4 h-4 text-emerald-400" />
              <span>
                Tap map to set:{" "}
                <strong className="text-white uppercase">{clickMode}</strong>
              </span>
            </div>

            <div className="flex items-center gap-2">
              <select
                onChange={(e) => {
                  const c = CITY_PRESETS.find((x) => x.name === e.target.value);
                  if (c) setCenter(c);
                }}
                className="rounded-xl border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white outline-none"
              >
                {CITY_PRESETS.map((c) => (
                  <option key={c.name} value={c.name}>
                    {c.name}
                  </option>
                ))}
              </select>

              <button
                onClick={handleUseMyLocation}
                className="flex items-center gap-1 rounded-xl bg-sky-500/15 border border-sky-500/40 px-3 py-1.5 text-xs font-semibold text-sky-300 hover:bg-sky-500/25"
              >
                <LocateFixed className="w-3.5 h-3.5" /> Use My Location
              </button>
            </div>
          </div>

          <div className="flex-1 rounded-2xl border border-slate-800 overflow-hidden min-h-[380px]">
            <LeafletMap
              center={center}
              userLocation={userLocation}
              pickup={pickup}
              dropoff={dropoff}
              selectedRide={selectedRide}
              onMapClick={handleMapClick}
            />
          </div>
        </section>
      </main>

      <OtpKycModal
        open={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        user={user}
        onAuthenticated={(u) => {
          setUser(u);
          setStatusBanner(`Verified as ${u.name} (${u.docType} + Live Selfie).`);
        }}
      />

      <PublishRideModal
        open={publishModalOpen}
        onClose={() => setPublishModalOpen(false)}
        user={user}
        onPublish={(newRide) => {
          setRides((prev) => [newRide, ...prev]);
          setSelectedRide(newRide);
          setStatusBanner("Route published live! Nearby commuters can now match.");
        }}
      />
    </div>
  );
}
