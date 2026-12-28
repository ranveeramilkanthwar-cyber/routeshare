# RouteShare — 24/7 Peer-to-Peer Intracity & Intercity Ride-Sharing

RouteShare is a full-stack, mobile-first Progressive Web App (PWA) connecting verified private car and two-wheeler owners with passengers traveling along the exact same street corridor—with **100% Free** rides or fuel-sharing strictly capped at **≤ 50% of commercial ride-hailing fares**.

## Architecture & Monorepo Structure
- **`apps/web`**: Next.js 15 (App Router, TypeScript), Tailwind CSS, Framer Motion, Leaflet + React-Leaflet (OpenStreetMap + OSRM street-wise routing), Socket.io client, Zustand, Recharts.
- **`apps/api`**: Node.js, Express (TypeScript), Socket.io, PostgreSQL + PostGIS (`001_init.sql` + `USE_MOCK_DB=true` zero-Docker fallback), Zod, JWT + bcrypt, Multer, Gemini Multimodal AI (`@google/genai` with deterministic local fallback).
- **`packages/shared`**: Shared TypeScript types, Zod validation schemas, `<= 50%` STA/RTA fare-cap calculator, and road-following polyline slicer (`matchAndSliceRoadCorridor`).
- **`docs/SYSTEM_DESIGN.md`**: Full architecture diagram, ER schema, PostGIS `ST_DWithin` + `ST_LineLocatePoint` corridor matching, and Socket.io contract.
- **`frontend/` & `ml/`**: Live GitHub Pages Vite PWA & RTX 5050 GPU-trained ML models (`10,000,000`-row dataset, `0.56 INR` MAE).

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

## Seeded Demo Accounts
- **Demo Passenger:** `rohan.rider@routeshare.in` / `RouteShare@2026`
- **Demo Driver:** `aarav.driver@routeshare.in` / `RouteShare@2026`
- **Demo Night Bike Rider (Women-Only):** `sneha.night@routeshare.in` / `RouteShare@2026`

## Feature Walkthrough
1. **Street-Wise Corridor Matching (`/` & `/rides/[id]`):** Open Discover to see real OSRM road-following polylines (`#0F766E` full driver road + `#16A34A` sliced shared segment + `#0284C7` passenger route)—zero straight lines.
2. **4-Digit Boarding PIN, Road-Following GPS & SOS (`/trips/[bookingId]`):** Verify the seeded 4-digit PIN via the OTP pad, click **Simulate Road GPS** to step along real OSRM street vertices, click **Test Deviation** to trigger silent safety check-in, copy the **Guardian Link** (`/track/[token]`), or trigger the floating **SOS** button.
3. **Multimodal KYC (`/verify`) & Impact Analytics (`/dashboard`):** Upload masked ID/RC docs, capture a live webcam selfie, and monitor cumulative fuel savings (₹) and CO₂ reductions (kg).
