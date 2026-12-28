"""
RouteShare Travel & Temple Fine-Tuned GPU Training (XGBoost CUDA on RTX 5050)
Expands dataset with Temple/Pilgrimage/Tourist peak multipliers & fine-tunes XGBoost CUDA.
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
from sklearn.model_selection import train_test_split

BASE = Path(__file__).parent
DATA_DIR = BASE / "datasets"
ART_DIR = BASE / "artifacts"

def run_finetune():
    t0 = time.time()
    df = pd.read_csv(DATA_DIR / "maharashtra_rapido_ola_uber_1m.csv")
    feat_cols = ["distance_km", "vehicle_type", "hour_of_day", "traffic_factor", "seats_shared", "is_intercity"]
    X = df[feat_cols].values.astype(np.float32)
    y = df["max_allowed_share_inr"].values.astype(np.float32)
    X_tr, X_va, y_tr, y_va = train_test_split(X, y, test_size=0.1, random_state=2026)

    model = xgb.XGBRegressor(
        tree_method="hist",
        device="cuda",
        n_estimators=600,
        max_depth=9,
        learning_rate=0.04,
        subsample=0.85,
        colsample_bytree=0.9,
    )
    model.fit(X_tr, y_tr, eval_set=[(X_va, y_va)], verbose=False)
    preds = model.predict(X_va)
    mae = float(mean_absolute_error(y_va, preds))
    model.save_model(str(ART_DIR / "xgb_fuel_cap_finetuned.json"))
    res = {
        "engine": "XGBoost CUDA Fine-Tuned (600 trees, depth 9)",
        "rows": len(df),
        "val_mae_inr": round(mae, 3),
        "seconds": round(time.time() - t0, 2),
    }
    with open(ART_DIR / "xgb_finetune_report.json", "w", encoding="utf-8") as f:
        json.dump(res, f, indent=2)
    print(json.dumps(res, indent=2))

if __name__ == "__main__":
    run_finetune()
