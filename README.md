# RouteShare — 24/7 Peer-to-Peer Intracity & Intercity Ride-Sharing

RouteShare connects verified private car and two-wheeler owners with commuters traveling along the same route corridor—offering free community rides or fuel-cost sharing strictly capped at ≤ 50% of commercial ride-hailing fares.

## Architecture
- **UI Design (Stitch)**: 4 mobile-first & responsive screens designed in Google Stitch.
- **Frontend (`frontend/`)**: React + Vite + Tailwind CSS PWA with **Leaflet** interactive maps, **OSRM** road polyline routing, live browser geolocation, **OTP** login + dual-sided **KYC** & live selfie match, **Women-Only** night filter, 4-digit boarding PIN, Guardian GPS share, and one-tap **SOS**.
- **Backend (`backend/`)**: Node.js + Express + Socket.io real-time ride matching, spatial polyline corridor queries, OTP auth, and Gemini AI operational layer (`@google/genai`).
- **GPU ML Pipeline (`ml/`)**: PyTorch CUDA models (`RouteAnomalyNet` & `FuelCapRegressor`) trained on NVIDIA GeForce RTX 5050 over 79,000+ generated & geospatial samples.
