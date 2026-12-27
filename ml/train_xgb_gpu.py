"""
RouteShare Full-Scale GPU Training Pipeline (XGBoost CUDA on NVIDIA RTX 5050)
Trains on:
1. 1,000,000-row Maharashtra STA/RTA Rapido/Ola/Uber Fare-Cap Dataset
2. 300,000-row Maharashtra Route-Deviation & Night-Safety Telemetry Dataset
Saves trained CUDA models & evaluation metrics to ml/artifacts/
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
from sklearn.metrics import accuracy_score, mean_absolute_error
from sklearn.model_selection import train_test_split

BASE = Path(__file__).parent
DATA_DIR = BASE / "datasets"
ART_DIR = BASE / "artifacts"
ART_DIR.mkdir(parents=True, exist_ok=True)


def train_fuel_cap_1m():
    t0 = time.time()
    df = pd.read_csv(DATA_DIR / "maharashtra_rapido_ola_uber_1m.csv")
    feat_cols = ["distance_km", "vehicle_type", "hour_of_day", "traffic_factor", "seats_shared", "is_intercity"]
    X = df[feat_cols].values.astype(np.float32)
    y = df["max_allowed_share_inr"].values.astype(np.float32)
    X_tr, X_va, y_tr, y_va = train_test_split(X, y, test_size=0.1, random_state=42)

    model = xgb.XGBRegressor(
        tree_method="hist",
        device="cuda",
        n_estimators=400,
        max_depth=8,
        learning_rate=0.05,
        subsample=0.85,
        colsample_bytree=0.9,
    )
    model.fit(X_tr, y_tr, eval_set=[(X_va, y_va)], verbose=False)
    preds = model.predict(X_va)
    mae = float(mean_absolute_error(y_va, preds))
    model.save_model(str(ART_DIR / "xgb_fuel_cap_1m.json"))
    return {
        "rows": len(df),
        "val_mae_inr": round(mae, 3),
        "seconds": round(time.time() - t0, 2),
    }


def train_anomaly_300k():
    t0 = time.time()
    df = pd.read_csv(DATA_DIR / "route_telemetry.csv")
    feat_cols = [
        "deviation_m", "speed_kmh", "stop_duration_s",
        "hour_of_day", "progress_ratio", "heading_diff_deg", "is_night",
    ]
    X = df[feat_cols].values.astype(np.float32)
    y = df["anomaly_label"].values.astype(np.int32)
    X_tr, X_va, y_tr, y_va = train_test_split(X, y, test_size=0.1, random_state=42, stratify=y)

    model = xgb.XGBClassifier(
        tree_method="hist",
        device="cuda",
        n_estimators=300,
        max_depth=7,
        learning_rate=0.06,
        subsample=0.85,
    )
    model.fit(X_tr, y_tr, eval_set=[(X_va, y_va)], verbose=False)
    preds = model.predict(X_va)
    acc = float(accuracy_score(y_va, preds))
    model.save_model(str(ART_DIR / "xgb_anomaly_300k.json"))
    return {
        "rows": len(df),
        "val_accuracy": round(acc, 5),
        "seconds": round(time.time() - t0, 2),
    }


if __name__ == "__main__":
    t_all = time.time()
    fuel_res = train_fuel_cap_1m()
    anom_res = train_anomaly_300k()
    report = {
        "engine": "XGBoost CUDA (tree_method=hist, device=cuda)",
        "total_rows_trained": fuel_res["rows"] + anom_res["rows"],
        "total_seconds": round(time.time() - t_all, 2),
        "fuel_cap_1m": fuel_res,
        "anomaly_300k": anom_res,
    }
    with open(ART_DIR / "xgb_gpu_report.json", "w", encoding="utf-8") as f:
        json.dump(report, f, indent=2)
    print(json.dumps(report, indent=2))
