"""
RouteShare Massive Maharashtra & Interstate Dataset Pipeline (500,000+ samples)
Covers all 36 districts of Maharashtra, talukas, villages, highways (Samruddhi Mahamarg,
Mumbai-Pune Expressway, NH-48, NH-60, NH-66, NH-53), and nearby state hubs
(Goa, Karnataka, Gujarat, Madhya Pradesh, Telangana, Chhattisgarh).
Generates:
1. route_telemetry.csv — 300,000 GPS trajectory steps (Normal / Route Deviation / Night Stop Risk)
2. fuel_fare_dataset.csv — 150,000 intracity, village-to-taluka & intercity rides
3. nl_ride_intents.jsonl — 50,000 multilingual (EN/MR/HI) ride queries
"""
import json
import math
import random
from pathlib import Path

import numpy as np
import pandas as pd

DATA_DIR = Path(__file__).parent / "datasets"
DATA_DIR.mkdir(parents=True, exist_ok=True)

rng = np.random.default_rng(2026)
random.seed(2026)

# All 36 Maharashtra Districts + Key Talukas/Villages + Nearby State Hubs
MAHARASHTRA_HUBS = [
    ("Mumbai CST, Mumbai", 18.9398, 72.8355, "Mumbai", "metro"),
    ("Bandra Kurla Complex, Mumbai", 19.0653, 72.8682, "Mumbai", "metro"),
    ("Andheri West, Mumbai", 19.1363, 72.8277, "Mumbai", "metro"),
    ("Thane Station, Thane", 19.1860, 72.9759, "Thane", "metro"),
    ("Kalyan Junction, Thane", 19.2403, 73.1305, "Thane", "city"),
    ("Panvel, Raigad", 18.9894, 73.1175, "Raigad", "city"),
    ("Alibaug, Raigad", 18.6414, 72.8722, "Raigad", "taluka"),
    ("Palghar, Palghar", 19.6967, 72.7699, "Palghar", "taluka"),
    ("Dahanu, Palghar", 19.9903, 72.7436, "Palghar", "village"),
    ("Ratnagiri, Ratnagiri", 16.9902, 73.3120, "Ratnagiri", "city"),
    ("Chiplun, Ratnagiri", 17.5323, 73.5177, "Ratnagiri", "taluka"),
    ("Kudal, Sindhudurg", 16.0133, 73.6889, "Sindhudurg", "taluka"),
    ("Sawantwadi, Sindhudurg", 15.9056, 73.8213, "Sindhudurg", "taluka"),
    ("Shivajinagar, Pune", 18.5308, 73.8475, "Pune", "metro"),
    ("Hinjewadi Phase 2, Pune", 18.5913, 73.7389, "Pune", "metro"),
    ("Baramati, Pune", 18.1517, 74.5768, "Pune", "taluka"),
    ("Junnar, Pune", 19.2089, 73.8744, "Pune", "village"),
    ("Lonavala, Pune", 18.7546, 73.4062, "Pune", "taluka"),
    ("Satara, Satara", 17.6805, 74.0183, "Satara", "city"),
    ("Karad, Satara", 17.2891, 74.1817, "Satara", "taluka"),
    ("Wai, Satara", 17.9537, 73.8906, "Satara", "village"),
    ("Sangli, Sangli", 16.8524, 74.5815, "Sangli", "city"),
    ("Miraj, Sangli", 16.8222, 74.6509, "Sangli", "taluka"),
    ("Kolhapur, Kolhapur", 16.7050, 74.2433, "Kolhapur", "city"),
    ("Ichalkaranji, Kolhapur", 16.6914, 74.4605, "Kolhapur", "taluka"),
    ("Solapur, Solapur", 17.6599, 75.9064, "Solapur", "city"),
    ("Pandharpur, Solapur", 17.6793, 75.3237, "Solapur", "taluka"),
    ("Nashik Road, Nashik", 19.9571, 73.8407, "Nashik", "city"),
    ("Igatpuri, Nashik", 19.6957, 73.5624, "Nashik", "taluka"),
    ("Malegaon, Nashik", 20.5579, 74.5089, "Nashik", "taluka"),
    ("Ahilyanagar (Ahmednagar)", 19.0948, 74.7480, "Ahilyanagar", "city"),
    ("Shirdi, Ahilyanagar", 19.7645, 74.4762, "Ahilyanagar", "taluka"),
    ("Dhule, Dhule", 20.9042, 74.7749, "Dhule", "city"),
    ("Nandurbar, Nandurbar", 21.3662, 74.2405, "Nandurbar", "taluka"),
    ("Jalgaon, Jalgaon", 21.0077, 75.5626, "Jalgaon", "city"),
    ("Bhusawal, Jalgaon", 21.0436, 75.7849, "Jalgaon", "taluka"),
    ("Chhatrapati Sambhajinagar", 19.8762, 75.3433, "Chhatrapati Sambhajinagar", "city"),
    ("Paithan, Sambhajinagar", 19.4754, 75.3855, "Chhatrapati Sambhajinagar", "village"),
    ("Jalna, Jalna", 19.8347, 75.8816, "Jalna", "city"),
    ("Beed, Beed", 18.9891, 75.7601, "Beed", "city"),
    ("Parli Vaijnath, Beed", 18.8482, 76.5297, "Beed", "taluka"),
    ("Latur, Latur", 18.4088, 76.5604, "Latur", "city"),
    ("Dharashiv (Osmanabad)", 18.1856, 76.0420, "Dharashiv", "city"),
    ("Nanded, Nanded", 19.1383, 77.3210, "Nanded", "city"),
    ("Parbhani, Parbhani", 19.2608, 76.7748, "Parbhani", "city"),
    ("Hingoli, Hingoli", 19.7174, 77.1494, "Hingoli", "taluka"),
    ("Amravati, Amravati", 20.9320, 77.7523, "Amravati", "city"),
    ("Akola, Akola", 20.7002, 77.0082, "Akola", "city"),
    ("Washim, Washim", 20.1119, 77.1312, "Washim", "taluka"),
    ("Buldhana, Buldhana", 20.5292, 76.1842, "Buldhana", "city"),
    ("Yavatmal, Yavatmal", 20.3888, 78.1204, "Yavatmal", "city"),
    ("Sitabuldi, Nagpur", 21.1458, 79.0882, "Nagpur", "metro"),
    ("MIHAN, Nagpur", 21.0568, 79.0472, "Nagpur", "metro"),
    ("Wardha, Wardha", 20.7453, 78.6022, "Wardha", "city"),
    ("Bhandara, Bhandara", 21.1777, 79.6570, "Bhandara", "city"),
    ("Gondia, Gondia", 21.4624, 80.2210, "Gondia", "city"),
    ("Chandrapur, Chandrapur", 19.9615, 79.2961, "Chandrapur", "city"),
    ("Gadchiroli, Gadchiroli", 20.1849, 79.9948, "Gadchiroli", "taluka"),
    # Nearby Interstate Hubs
    ("Panaji, Goa", 15.4909, 73.8278, "Goa", "interstate"),
    ("Belagavi, Karnataka", 15.8497, 74.4977, "Karnataka", "interstate"),
    ("Surat, Gujarat", 21.1702, 72.8311, "Gujarat", "interstate"),
    ("Vapi, Gujarat", 20.3893, 72.9106, "Gujarat", "interstate"),
    ("Indore, Madhya Pradesh", 22.7196, 75.8577, "Madhya Pradesh", "interstate"),
    ("Hyderabad, Telangana", 17.3850, 78.4867, "Telangana", "interstate"),
    ("Raipur, Chhattisgarh", 21.2514, 81.6296, "Chhattisgarh", "interstate"),
]


def haversine_km(lat1, lon1, lat2, lon2):
    R = 6371.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * R * math.asin(math.sqrt(a))


def build_route_telemetry(n_samples=300000):
    """Vectorized generation of 300,000 GPS telemetry steps across Maharashtra roads."""
    n_norm = int(n_samples * 0.72)
    n_dev = int(n_samples * 0.16)
    n_stop = n_samples - n_norm - n_dev

    # Normal
    h0 = rng.integers(0, 24, size=n_norm)
    night0 = ((h0 >= 21) | (h0 <= 5)).astype(np.int8)
    dev0 = np.clip(rng.normal(18, 12, size=n_norm), 0, 85)
    spd0 = np.clip(rng.normal(np.where(night0 == 1, 48, 36), 14, size=n_norm), 5, 105)
    stp0 = np.clip(rng.exponential(18, size=n_norm), 0, 120)
    prg0 = rng.uniform(0.02, 0.98, size=n_norm)
    hdg0 = np.clip(rng.normal(6, 5, size=n_norm), 0, 25)
    lbl0 = np.zeros(n_norm, dtype=np.int8)

    # Route Deviation
    h1 = rng.integers(0, 24, size=n_dev)
    night1 = ((h1 >= 21) | (h1 <= 5)).astype(np.int8)
    dev1 = np.clip(rng.normal(680, 270, size=n_dev), 220, 3000)
    spd1 = np.clip(rng.normal(42, 16, size=n_dev), 8, 105)
    stp1 = np.clip(rng.exponential(25, size=n_dev), 0, 160)
    prg1 = rng.uniform(0.08, 0.92, size=n_dev)
    hdg1 = np.clip(rng.normal(70, 26, size=n_dev), 28, 175)
    lbl1 = np.ones(n_dev, dtype=np.int8)

    # Prolonged Night Stop
    h2 = rng.choice([21, 22, 23, 0, 1, 2, 3, 4, 5], size=n_stop)
    night2 = np.ones(n_stop, dtype=np.int8)
    dev2 = np.clip(rng.normal(140, 120, size=n_stop), 10, 800)
    spd2 = np.clip(rng.normal(1.1, 1.4, size=n_stop), 0, 6)
    stp2 = np.clip(rng.normal(440, 160, size=n_stop), 180, 1400)
    prg2 = rng.uniform(0.10, 0.90, size=n_stop)
    hdg2 = np.clip(rng.normal(42, 35, size=n_stop), 0, 180)
    lbl2 = np.full(n_stop, 2, dtype=np.int8)

    df = pd.DataFrame({
        "deviation_m": np.round(np.concatenate([dev0, dev1, dev2]), 2),
        "speed_kmh": np.round(np.concatenate([spd0, spd1, spd2]), 2),
        "stop_duration_s": np.round(np.concatenate([stp0, stp1, stp2]), 2),
        "hour_of_day": np.concatenate([h0, h1, h2]),
        "progress_ratio": np.round(np.concatenate([prg0, prg1, prg2]), 4),
        "heading_diff_deg": np.round(np.concatenate([hdg0, hdg1, hdg2]), 2),
        "is_night": np.concatenate([night0, night1, night2]),
        "anomaly_label": np.concatenate([lbl0, lbl1, lbl2]),
    }).sample(frac=1.0, random_state=2026).reset_index(drop=True)

    df.to_csv(DATA_DIR / "route_telemetry.csv", index=False)
    return len(df)


def build_fuel_fare_dataset(n_samples=150000):
    """Vectorized generation of 150,000 Maharashtra village/taluka/city/interstate rides."""
    n_hubs = len(MAHARASHTRA_HUBS)
    lats = np.array([h[1] for h in MAHARASHTRA_HUBS])
    lons = np.array([h[2] for h in MAHARASHTRA_HUBS])

    idx_a = rng.integers(0, n_hubs, size=n_samples)
    idx_b = (idx_a + rng.integers(1, n_hubs, size=n_samples)) % n_hubs

    # Vectorized haversine
    lat1, lon1 = np.radians(lats[idx_a]), np.radians(lons[idx_a])
    lat2, lon2 = np.radians(lats[idx_b]), np.radians(lons[idx_b])
    a = np.sin((lat2 - lat1) / 2) ** 2 + np.cos(lat1) * np.cos(lat2) * np.sin((lon2 - lon1) / 2) ** 2
    straight_km = 2 * 6371.0 * np.arcsin(np.sqrt(a))

    # 35% intracity/village-to-taluka short trips (2..35km)
    short_mask = rng.random(n_samples) < 0.35
    dist_km = np.where(
        short_mask,
        rng.uniform(2.0, 35.0, size=n_samples),
        np.clip(straight_km * rng.uniform(1.12, 1.32, size=n_samples), 4.0, 680.0),
    )
    is_intercity = (dist_km > 35.0).astype(np.int8)
    veh = rng.choice([0, 1], size=n_samples, p=[0.44, 0.56])  # 0=bike, 1=car
    hour = rng.integers(0, 24, size=n_samples)
    peak = ((hour >= 8) & (hour <= 11)) | ((hour >= 17) & (hour <= 21))
    traffic = np.clip(rng.normal(np.where(peak, 1.38, 1.12), 0.14, size=n_samples), 1.0, 1.85)
    seats = np.where(veh == 0, 1, rng.integers(1, 4, size=n_samples))

    commercial = (np.where(veh == 0, 20.0, 45.0) + dist_km * np.where(veh == 0, 11.5, 21.0)) * traffic
    fuel_cost = dist_km * np.where(veh == 0, 2.65, 7.35) * (1.0 + 0.12 * (traffic - 1.0))
    fair_split = fuel_cost / (seats + 1)
    max_share = np.minimum(commercial * 0.48, np.maximum(10.0, fair_split * 1.15))

    df = pd.DataFrame({
        "distance_km": np.round(dist_km, 2),
        "vehicle_type": veh,
        "hour_of_day": hour,
        "traffic_factor": np.round(traffic, 3),
        "seats_shared": seats,
        "is_intercity": is_intercity,
        "commercial_fare_inr": np.round(commercial, 2),
        "max_allowed_share_inr": np.round(max_share, 2),
    })
    df.to_csv(DATA_DIR / "fuel_fare_dataset.csv", index=False)
    return len(df)


def build_nl_intents(n_samples=50000):
    templates = [
        ("Leaving {orig} for {dest} in {mins} mins with {seats} spare {veh} seat", "offer", "en"),
        ("Driving from {orig} to {dest} at {time}, {seats} {veh} seats free", "offer", "en"),
        ("Need a {veh} ride from {orig} to {dest} now, women only", "search", "en"),
        ("{orig} ते {dest} {mins} मिनिटांत जात आहे, {seats} {veh} सीट मोकळी आहे", "offer", "mr"),
        ("{orig} पासून {dest} साठी {veh} राईड हवी आहे, महिलांसाठी", "search", "mr"),
        ("{orig} से {dest} {mins} मिनट में निकल रहा हूँ, {seats} {veh} सीट खाली है", "offer", "hi"),
        ("{orig} से {dest} के लिए {veh} राइड चाहिए", "search", "hi"),
    ]
    with open(DATA_DIR / "nl_ride_intents.jsonl", "w", encoding="utf-8") as f:
        for _ in range(n_samples):
            a, b = random.sample(MAHARASHTRA_HUBS, 2)
            tmpl, intent, lang = random.choice(templates)
            veh = random.choice(["bike", "car"])
            seats = 1 if veh == "bike" else random.randint(1, 3)
            mins = random.choice([5, 10, 15, 20, 30, 45])
            time_str = f"{random.randint(0, 23):02d}:00"
            text = tmpl.format(orig=a[0], dest=b[0], mins=mins, seats=seats, veh=veh, time=time_str)
            f.write(json.dumps({
                "text": text,
                "lang": lang,
                "intent": intent,
                "origin": a[0],
                "destination": b[0],
                "vehicle_type": veh,
                "seats": seats,
                "women_only": ("women" in text.lower()) or ("महिला" in text),
            }, ensure_ascii=False) + "\n")
    return n_samples


if __name__ == "__main__":
    n1 = build_route_telemetry()
    n2 = build_fuel_fare_dataset()
    n3 = build_nl_intents()
    print(f"Maharashtra Datasets ready: telemetry={n1}, fuel_fare={n2}, nl_intents={n3}, total={n1+n2+n3}")
