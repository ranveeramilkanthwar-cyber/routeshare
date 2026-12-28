/**
 * Dynamic Varied Rider & Ride Generator
 * Generates unique, realistic Maharashtra & Interstate carpool/bikepool riders
 * per search, corridor, and user location—never showing the same riders repeatedly.
 */
import { calculateMaxFuelCapInr, formatClockTiming } from "./spatial";

const MALE_NAMES = [
  "Aarav Deshmukh", "Omkar Kulkarni", "Siddharth Joshi", "Pratik Patil", "Rohan Shinde",
  "Vikram Chavan", "Nikhil Pawar", "Tanmay Gokhale", "Saurabh Jadhav", "Harshad Bhosale",
  "Kunal More", "Akshay Sawant", "Tejas Mane", "Yashwant Rane", "Chinmay Phadke",
  "Abhishek Kadam", "Gaurav Thorat", "Vivek Deshpande", "Mandar Kulkarni", "Amey Chitale",
];

const FEMALE_NAMES = [
  "Sneha Kulkarni", "Prajakta Joshi", "Tejaswini Patil", "Ananya Deshmukh", "Meera Sawant",
  "Aditi Bhosale", "Neha Shinde", "Rutuja Pawar", "Pooja Chavan", "Sayali Gokhale",
  "Manasi Phadke", "Shraddha Kadam", "Kalyani More", "Pallavi Thorat", "Gauri Rane",
];

const CARS = [
  "Tata Nexon EV", "Maruti Swift Dzire", "Hyundai i20", "Maruti Ertiga",
  "Mahindra XUV700", "Honda City", "Tata Tiago EV", "Toyota Innova Hycross",
];

const BIKES = [
  "Ather 450X", "TVS iQube EV", "Royal Enfield Hunter 350", "Honda CB350",
  "Bajaj Pulsar N160", "Honda Activa 6G", "Ola S1 Pro", "Yamaha FZ-S",
];

const RTO_CODES = ["MH-01", "MH-02", "MH-04", "MH-09", "MH-12", "MH-14", "MH-15", "MH-20", "MH-31", "MH-43"];

function seededRand(seed) {
  let x = Math.sin(seed) * 10000;
  return x - Math.floor(x);
}

export function generateVariedCorridorRides({ pickup, dropoff, route, count = 4 }) {
  if (!pickup || !dropoff || !route) return [];
  const baseSeed =
    Math.round((pickup.lat + dropoff.lng) * 10000) + Math.floor(Date.now() / 60000);

  const generated = [];
  for (let i = 0; i < count; i++) {
    const s = baseSeed + i * 137;
    const isBike = i % 2 === 1;
    const isFemale = seededRand(s + 1) > 0.52;
    const womenOnly = isFemale && seededRand(s + 2) > 0.4;
    const isFree = seededRand(s + 3) > 0.82;

    const names = isFemale ? FEMALE_NAMES : MALE_NAMES;
    const driverName = names[Math.floor(seededRand(s + 4) * names.length)];
    const vehicleModel = isBike
      ? BIKES[Math.floor(seededRand(s + 5) * BIKES.length)]
      : CARS[Math.floor(seededRand(s + 6) * CARS.length)];
    const rto = RTO_CODES[Math.floor(seededRand(s + 7) * RTO_CODES.length)];
    const num = 1000 + Math.floor(seededRand(s + 8) * 8999);

    const seatsAvailable = isBike ? 1 : 1 + Math.floor(seededRand(s + 9) * 3);
    const offsetMins = 5 + i * 12 + Math.floor(seededRand(s + 10) * 10);
    const timing = formatClockTiming(offsetMins, route.durationMin);
    const cap = calculateMaxFuelCapInr({
      distanceKm: route.distanceKm,
      vehicleType: isBike ? "bike" : "car",
      seats: seatsAvailable,
    });

    const discountFactor = 0.85 + seededRand(s + 11) * 0.15;
    const priceInr = isFree ? 0 : Math.max(10, Math.round(cap.maxAllowedShareInr * discountFactor));

    generated.push({
      id: `dyn-${baseSeed}-${i}`,
      isDynamic: true,
      driverName,
      driverGender: isFemale ? "female" : "male",
      verifiedKyc: true,
      selfieMatched: true,
      rating: Number((4.75 + seededRand(s + 12) * 0.25).toFixed(2)),
      vehicleType: isBike ? "bike" : "car",
      vehicleModel,
      plateNumber: `${rto}-RS-${num}`,
      originName: pickup.name || "Selected Pickup",
      destName: dropoff.name || "Selected Drop-off",
      corridorTag: route.streets?.[i % Math.max(1, route.streets?.length || 1)]
        ? `Via ${route.streets[i % route.streets.length]}`
        : "OSRM Street Match",
      departureTime: `${timing.depStr} → ${timing.arrStr} (${route.durationMin}m)`,
      seatsAvailable,
      totalSeats: seatsAvailable,
      isFree,
      priceInr,
      commercialFareInr: cap.commercialFareInr,
      womenOnly,
      distanceKm: route.distanceKm,
      boardingPin: String(1000 + Math.floor(seededRand(s + 13) * 8999)),
      polyline: route.polyline,
    });
  }
  return generated;
}
