# RouteShare — Master Architecture & Execution Plan

## 1. Problem Statement & Core Architecture
RouteShare is a 24/7 peer-to-peer carpooling and bikepooling platform for **intracity** (street, village, taluka, metro) and **intercity/interstate** travel across Maharashtra and nearby states.
- **Cost-Sharing Cap**: Free community rides (₹0) or fuel-cost sharing strictly capped at **≤ 50%** of commercial STA/RTA Rapido/Ola/Uber fares.
- **Geospatial Corridor Matching**: Evaluates full OSRM street polylines (`backend/sql/schema.sql` PostGIS `ST_DWithin` + `ST_LineLocatePoint` and `frontend/src/utils/spatial.js`) so passengers can join any middle segment of a route.
- **Dual-Sided KYC & 24/7 Night Safety**: OTP login/register, Government ID + Vehicle RC + live webcam selfie match (`OtpKycModal.jsx`), 4-digit Boarding PIN, Women-Only filter, Guardian GPS sharing, route-deviation/night-stop anomaly detection, and one-tap SOS (`ActiveRideSafety.jsx`).

## 2. Full Stack
- **Frontend PWA**: React 18, Vite 6, Tailwind CSS v4, Leaflet, OSRM, OpenStreetMap Nominatim, Web Speech API, WebRTC Camera, Service Worker (`sw.js`), IndexedDB (`routeshare_db_v1`), full EN / मराठी / हिन्दी i18n, and 4 visual themes (`Dark`, `Light`, `Amber`, `Eco`).
- **Backend**: Node.js 22, Express, Socket.io, Gemini AI (`@google/genai`), PostgreSQL + PostGIS schema (`backend/sql/schema.sql`).
- **GPU ML Pipeline**: PyTorch 2.11 CUDA (`RouteAnomalyNet`, `FuelCapRegressor`) + XGBoost CUDA (`10,000,000`-row dataset, `0.56 INR` MAE) trained on NVIDIA GeForce RTX 5050.
