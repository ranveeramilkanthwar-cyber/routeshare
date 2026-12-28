import "dotenv/config";
import bcrypt from "bcryptjs";
import { dbStore } from "./store.js";
import { fetchStrictStreetRoute } from "../services/osrm.js";

async function seed() {
  console.log(`Seeding RouteShare database (USE_MOCK_DB=${dbStore.isMockMode()})...`);

  const demoPasswordHash = await bcrypt.hash("RouteShare@2026", 10);

  let driver1 = await dbStore.findUserByEmail("aarav.driver@routeshare.in");
  if (!driver1) {
    driver1 = {
      ...(await dbStore.createUser({
        id: "11111111-1111-4111-8111-111111111101",
        fullName: "Aarav Deshmukh",
        email: "aarav.driver@routeshare.in",
        phone: "+919876543210",
        passwordHash: demoPasswordHash,
        gender: "male",
        role: "both",
        kycStatus: "verified",
      })),
      passwordHash: demoPasswordHash,
    };
    await dbStore.saveKycVerification({
      userId: driver1.id,
      docType: "Driving License",
      maskedDocRef: "XXXX-XXXX-4821",
      vehicleType: "car",
      vehicleNumber: "MH-12-RS-4821",
      vehicleModel: "Tata Nexon EV",
      selfieMatchScore: 0.97,
      geminiVerificationJson: { summary: "Verified Driving License & Vehicle RC" },
      status: "verified",
    });
  }

  let driver2 = await dbStore.findUserByEmail("sneha.night@routeshare.in");
  if (!driver2) {
    driver2 = {
      ...(await dbStore.createUser({
        id: "11111111-1111-4111-8111-111111111102",
        fullName: "Sneha Kulkarni",
        email: "sneha.night@routeshare.in",
        phone: "+919876543211",
        passwordHash: demoPasswordHash,
        gender: "female",
        role: "both",
        kycStatus: "verified",
      })),
      passwordHash: demoPasswordHash,
    };
    await dbStore.saveKycVerification({
      userId: driver2.id,
      docType: "Driving License",
      maskedDocRef: "XXXX-XXXX-9014",
      vehicleType: "bike",
      vehicleNumber: "MH-14-EV-9014",
      vehicleModel: "Ather 450X",
      selfieMatchScore: 0.98,
      geminiVerificationJson: { summary: "Verified Female Rider & 2-Wheeler RC" },
      status: "verified",
    });
  }

  let passenger = await dbStore.findUserByEmail("rohan.rider@routeshare.in");
  if (!passenger) {
    passenger = {
      ...(await dbStore.createUser({
        id: "11111111-1111-4111-8111-111111111103",
        fullName: "Rohan Joshi",
        email: "rohan.rider@routeshare.in",
        phone: "+919876543212",
        passwordHash: demoPasswordHash,
        gender: "male",
        role: "rider",
        kycStatus: "verified",
      })),
      passwordHash: demoPasswordHash,
    };
    await dbStore.addContact(passenger.id, {
      name: "Meera Joshi (Guardian)",
      phone: "+919822001122",
      relationship: "Mother",
      notifyOnNightRide: true,
    });
  }

  const existing = await dbStore.matchRides({});
  if (existing.length > 0) {
    console.log(`Already seeded ${existing.length} road-wise rides.`);
    return;
  }

  const demoRoutes = [
    {
      id: "22222222-2222-4222-8222-222222222201",
      driverId: driver1.id,
      vehicleType: "car" as const,
      vehicleModel: "Tata Nexon EV",
      originName: "Hinjewadi Phase 2, Pune",
      destName: "Kharadi EON IT Park, Pune",
      origin: { lat: 18.5913, lng: 73.7389 },
      dest: { lat: 18.5515, lng: 73.9498 },
      totalSeats: 3,
      isFree: false,
      pricePerSeatInr: 75,
      womenOnly: false,
      departureTime: new Date(Date.now() + 20 * 60000).toISOString(),
      notes: "Taking Mumbai-Bangalore bypass & University Circle. Mid-route pickups welcome.",
    },
    {
      id: "22222222-2222-4222-8222-222222222202",
      driverId: driver2.id,
      vehicleType: "bike" as const,
      vehicleModel: "Ather 450X",
      originName: "Andheri West, Mumbai",
      destName: "Bandra Kurla Complex (BKC), Mumbai",
      origin: { lat: 19.1363, lng: 72.8277 },
      dest: { lat: 19.0653, lng: 72.8682 },
      totalSeats: 1,
      isFree: true,
      pricePerSeatInr: 0,
      womenOnly: true,
      departureTime: new Date(Date.now() + 15 * 60000).toISOString(),
      notes: "Free community women-only bike ride along Western Express Highway. Spare helmet available.",
    },
    {
      id: "22222222-2222-4222-8222-222222222203",
      driverId: driver1.id,
      vehicleType: "car" as const,
      vehicleModel: "Tata Nexon EV",
      originName: "Shivajinagar, Pune",
      destName: "Panvel, Navi Mumbai",
      origin: { lat: 18.5308, lng: 73.8475 },
      dest: { lat: 18.9894, lng: 73.1175 },
      totalSeats: 3,
      isFree: false,
      pricePerSeatInr: 220,
      womenOnly: false,
      departureTime: new Date().setHours(21, 30, 0, 0) > Date.now()
        ? new Date(new Date().setHours(21, 30, 0, 0)).toISOString()
        : new Date(Date.now() + 3600 * 1000).toISOString(),
      notes: "Mumbai–Pune Expressway night-safe carpool. Lonavala & Khalapur mid-route pickups supported.",
    },
  ];

  for (const r of demoRoutes) {
    const road = await fetchStrictStreetRoute({
      origin: r.origin,
      destination: r.dest,
      vehicleType: r.vehicleType,
      seats: r.totalSeats,
      profile: "driving",
    });
    await dbStore.createRide({
      ...r,
      routePolyline: road.polyline,
      distanceKm: road.distanceKm,
      durationMin: road.durationMin,
    });
    console.log(`Seeded street-wise ride: ${r.originName} -> ${r.destName} (${road.polyline.coordinates.length} OSRM road vertices)`);
  }

  // Seed one active demo booking with 4-digit PIN & guardian share token
  const seededBooking = await dbStore.createBooking({
    rideId: demoRoutes[0].id,
    passengerId: passenger.id,
    pickupName: "Baner Balewadi, Pune",
    dropoffName: "Viman Nagar, Pune",
    pickup: { lat: 18.559, lng: 73.7868 },
    dropoff: { lat: 18.5679, lng: 73.9143 },
    seatsBooked: 1,
  });
  console.log(`Seeded demo booking id=${seededBooking.id}, PIN=${seededBooking.boardingPin}, guardianToken=${seededBooking.guardianShareToken}`);
}

seed()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error("Seed failed:", err);
    process.exit(1);
  });
