# RouteShare — 24/7 Peer-to-Peer Intracity & Intercity Ride-Sharing

RouteShare is a full-stack, mobile-first Progressive Web App (PWA) connecting verified private car and two-wheeler owners with passengers traveling along the exact same street corridor—with **100% Free** rides or fuel-sharing strictly capped at **≤ 50% of commercial ride-hailing fares**.

## Architecture & Monorepo Structure
- **`apps/web`**: Next.js 15 (App Router, TypeScript), Tailwind CSS, Framer Motion, Leaflet + React-Leaflet (OpenStreetMap + OSRM street-wise routing + 1–5 km live radius radar), Socket.io client, Zustand, Recharts.
- **`apps/api`**: Node.js, Express (TypeScript), Socket.io, PostgreSQL + PostGIS (`001_init.sql` + `USE_MOCK_DB=true` instant fallback), Zod, JWT + bcrypt, Multer, Gemini Multimodal AI (`@google/genai` with deterministic local fallback).
- **`packages/shared`**: Shared TypeScript types (`intracity` | `intercity` trip types, exact road-KM contracts), Zod validation schemas, `<= 50%` STA/RTA fare-cap calculator, and road-following polyline slicer (`matchAndSliceRoadCorridor`, `polylineRoadLengthKm`).
- **`docs/SYSTEM_DESIGN.md`**: Full architecture diagram, ER schema, PostGIS `ST_DWithin` + `ST_LineLocatePoint` corridor matching, and Socket.io contract.
- **`frontend/` & `ml/`**: Live GitHub Pages Vite PWA & RTX 5050 GPU-trained ML models.

## Quick Start (Zero-Docker Local Run)
```bash
cp .env.example .env
npm install
npm run build:shared
npm run seed
```
Start API (`:4001`) and Web (`:3000`):
```bash
npm run dev:api
npm run dev:web
```
*(Or start PostgreSQL 16 + PostGIS 3.4 via `docker compose up -d` and set `USE_MOCK_DB=false` in `.env`.)*

## Pre-Seeded Realistic Dataset (`npm run seed`)
Compact OSRM street corridor templates (`apps/api/src/db/seed/data/`) expand cleanly into:
- **128 Users** (balanced `rider` / `driver` / `both` roles, genders, trust scores & CO₂/₹ savings)
- **90 KYC & Vehicle Records** (Indian cars & 2-wheelers, masked doc refs only, never raw IDs)
- **170 Emergency Contacts** with `notify_on_night_ride` flags
- **264 Rides** (`190 Intracity` across 0.5–5 km Pune/Mumbai rings + `74 Intercity` highways, day & night shifts)
- **320 Bookings**, **220 Chat Messages**, **48 Safety Events**, and **210 Trust Reviews**

## Seeded Demo Accounts (Password: `RouteShare@2026`)
- **Demo Passenger:** `rohan.rider@routeshare.in`
- **Demo Driver:** `aarav.driver@routeshare.in`
- **Demo Night Bike Rider (Women-Only):** `sneha.night@routeshare.in`

## Feature Walkthrough
1. **1–5 km Radar & Intracity / Intercity Modes (`/` & `/rides/[id]`):** Switch between `All`, `Intracity` (no destination required), and `Intercity`; toggle `1 km`–`5 km` radius pills centered on your live GPS or clicked map pin; view exact OSRM road KM (`pickup_road_km` via OSRM `/table/v1/driving` + sliced `shared_route_road_km`), `#0F766E` driver road, `#16A34A` shared corridor, `#D97706` road access path, and `#0284C7` passenger route.
2. **4-Digit Boarding PIN, Road-Following GPS & SOS (`/trips/[bookingId]`):** Verify the seeded 4-digit PIN via the OTP pad (`3173` on `/trips/23242ef1-9409-4505-a076-d5cd30b4ddb3`), simulate GPS strictly along OSRM street vertices, trigger route-deviation safety check-in, share Guardian tracking (`/track/[token]`), or send SOS.
3. **Multimodal KYC (`/verify`) & Impact Analytics (`/dashboard`):** Upload masked ID/RC docs, capture a live webcam selfie, manage emergency contacts, and view ₹ fuel savings & CO₂ charts.
