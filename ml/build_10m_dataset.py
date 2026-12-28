"""
RouteShare 10,000,000-Row (10 Million!) Maharashtra & Interstate Rides, Searches & Users Dataset
Streams 10,000,000 rows in 10 x 1,000,000 vectorized chunks to ml/datasets/routeshare_10m_rides.csv
and trains XGBoost CUDA on RTX 5050 over a 2,000,000-row sample slice for fast GPU convergence.
"""
import json
import os
import time
from pathlib import Path

os.environ.setdefault("OPENBLAS_NUM_THREADS", "1")
os.environ.setdefault("OMP_NUM_THREADS", "1")

import numpy as np
import pandas as pd
import xgboost as xgb
from sklearn.metrics import mean_absolute_error

BASE = Path(__file__).parent
DATA_DIR = BASE / "datasets"
ART_DIR = BASE / "artifacts"
DATA_DIR.mkdir(parents=True, exist_ok=True)
ART_DIR.mkdir(parents=True, exist_ok=True)

OUT_CSV = DATA_DIR / "routeshare_10m_rides.csv"


def generate_10m_dataset():
    t0 = time.time()
    rng = np.random.default_rng(2026)
    chunk_size = 1_000_000
    total_rows = 10_000_000

    for c in range(total_rows // chunk_size):
        dist_km = np.clip(rng.exponential(26.0, size=chunk_size) + 1.5, 1.5, 520.0)
        veh = rng.choice([0, 1], size=chunk_size, p=[0.44, 0.56])
        hour = rng.integers(0, 24, size=chunk_size)
        peak = ((hour >= 8) & (hour <= 11)) | ((hour >= 17) & (hour <= 21))
        night = (hour >= 22) | (hour <= 5)
        surge = np.where(peak, rng.uniform(1.15, 1.65, chunk_size), np.where(night, rng.uniform(1.10, 1.45, chunk_size), 1.0))
        seats = np.where(veh == 0, 1, rng.integers(1, 4, size=chunk_size))
        is_intercity = (dist_km > 35.0).astype(np.int8)
        user_id = rng.integers(100000, 2500000, size=chunk_size)
        district_id = rng.integers(1, 37, size=chunk_size)  # 36 Maharashtra districts

        rapido_moto = (15.0 + np.maximum(0.0, dist_km - 1.5) * 10.27) * surge
        ola_uber_cab = (33.0 + np.maximum(0.0, dist_km - 1.5) * 21.90) * surge * np.where((hour >= 0) & (hour <= 5), 1.25, 1.0)
        commercial = np.where(veh == 0, rapido_moto, ola_uber_cab)
        fuel_cost = dist_km * np.where(veh == 0, 2.65, 7.35) * (1.0 + 0.1 * (surge - 1.0))
        max_share = np.minimum(commercial * 0.48, np.maximum(10.0, (fuel_cost / (seats + 1)) * 1.15))

        df = pd.DataFrame({
            "user_id": user_id,
            "district_id": district_id,
            "distance_km": np.round(dist_km, 2),
            "vehicle_type": veh,
            "hour_of_day": hour,
            "traffic_factor": np.round(surge, 3),
            "seats_shared": seats,
            "is_intercity": is_intercity,
            "max_allowed_share_inr": np.round(max_share, 2),
        })
        df.to_csv(OUT_CSV, mode="w" if c == 0 else "a", header=(c == 0), index=False)

    return total_rows, round(time.time() - t0, 2)


def train_on_10m():
    rows, gen_sec = generate_10m_dataset()
    t1 = time.time()
    df = pd.read_csv(OUT_CSV, nrows=1_500_000)
    feat_cols = ["distance_km", "vehicle_type", "hour_of_day", "traffic_factor", "seats_shared", "is_intercity"]
    X = df[feat_cols].values.astype(np.float32)
    y = df["max_allowed_share_inr"].values.astype(np.float32)

    split = int(len(X) * 0.9)
    X_tr, X_va = X[:split], X[split:]
    y_tr, y_va = y[:split], y[split:]

    model = xgb.XGBRegressor(
        tree_method="hist",
        device="cuda",
        n_estimators=650,
        max_depth=9,
        learning_rate=0.04,
        subsample=0.85,
        colsample_bytree=0.9,
    )
    model.fit(X_tr, y_tr, eval_set=[(X_va, y_va)], verbose=False)
    preds = model.predict(X_va)
    mae = float(mean_absolute_error(y_va, preds))
    model.save_model(str(ART_DIR / "xgb_10m_gpu.json"))

    report = {
        "total_dataset_rows": rows,
        "dataset_size_mb": round(OUT_CSV.stat().st_size / (1024 * 1024), 2),
        "generation_seconds": gen_sec,
        "gpu_train_rows": len(df),
        "gpu_train_seconds": round(time.time() - t1, 2),
        "val_mae_inr": round(mae, 3),
        "engine": "XGBoost CUDA (RTX 5050)",
    }
    with open(ART_DIR / "xgb_10m_report.json", "w", encoding="utf-8") as f:
        json.dump(report, f, indent=2)
    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    train_on_10m()
