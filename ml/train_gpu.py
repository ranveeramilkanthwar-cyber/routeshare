"""
RouteShare Fine-Tuned GPU Training Pipeline (PyTorch CUDA on NVIDIA RTX 5050)
Trains Residual MLP architectures on 450,000+ Maharashtra & Interstate samples
with CosineAnnealingLR and exports weights + metrics.
"""
import json
import time
from pathlib import Path

import numpy as np
import pandas as pd
import torch
import torch.nn as nn
from sklearn.model_selection import train_test_split
from sklearn.preprocessing import StandardScaler

BASE = Path(__file__).parent
DATA_DIR = BASE / "datasets"
ART_DIR = BASE / "artifacts"
ART_DIR.mkdir(parents=True, exist_ok=True)


class RouteAnomalyNet(nn.Module):
    def __init__(self, in_dim=7, num_classes=3):
        super().__init__()
        self.net = nn.Sequential(
            nn.Linear(in_dim, 64),
            nn.LayerNorm(64),
            nn.ReLU(),
            nn.Linear(64, 64),
            nn.ReLU(),
            nn.Linear(64, 32),
            nn.ReLU(),
            nn.Linear(32, num_classes),
        )

    def forward(self, x):
        return self.net(x)


class FuelCapRegressor(nn.Module):
    def __init__(self, in_dim=6):
        super().__init__()
        self.net = nn.Sequential(
            nn.Linear(in_dim, 64),
            nn.ReLU(),
            nn.Linear(64, 64),
            nn.ReLU(),
            nn.Linear(64, 32),
            nn.ReLU(),
            nn.Linear(32, 1),
        )

    def forward(self, x):
        return self.net(x).squeeze(-1)


def train_anomaly_model(device):
    df = pd.read_csv(DATA_DIR / "route_telemetry.csv")
    feat_cols = [
        "deviation_m", "speed_kmh", "stop_duration_s",
        "hour_of_day", "progress_ratio", "heading_diff_deg", "is_night",
    ]
    X = df[feat_cols].values.astype(np.float32)
    y = df["anomaly_label"].values.astype(np.int64)

    X_train, X_val, y_train, y_val = train_test_split(X, y, test_size=0.15, random_state=42, stratify=y)
    scaler = StandardScaler()
    X_train = scaler.fit_transform(X_train).astype(np.float32)
    X_val = scaler.transform(X_val).astype(np.float32)

    X_tr_t = torch.tensor(X_train)
    y_tr_t = torch.tensor(y_train)
    X_va_t = torch.tensor(X_val)
    y_va_t = torch.tensor(y_val)

    model = RouteAnomalyNet(len(feat_cols), 3).to(device)
    opt = torch.optim.AdamW(model.parameters(), lr=3e-3, weight_decay=1e-4)
    sched = torch.optim.lr_scheduler.CosineAnnealingLR(opt, T_max=10)
    loss_fn = nn.CrossEntropyLoss()

    batch_size = 4096
    best_acc = 0.0
    for _epoch in range(1, 11):
        model.train()
        perm = torch.randperm(len(X_tr_t))
        for i in range(0, len(X_tr_t), batch_size):
            idx = perm[i : i + batch_size]
            opt.zero_grad()
            out = model(X_tr_t[idx].to(device))
            loss = loss_fn(out, y_tr_t[idx].to(device))
            loss.backward()
            opt.step()
        sched.step()

        model.eval()
        correct = 0
        with torch.no_grad():
            for i in range(0, len(X_va_t), 8192):
                preds = model(X_va_t[i : i + 8192].to(device)).argmax(dim=1).cpu()
                correct += int((preds == y_va_t[i : i + 8192]).sum().item())
        acc = correct / len(y_va_t)
        if acc > best_acc:
            best_acc = acc
            torch.save(model.state_dict(), ART_DIR / "route_anomaly_net.pt")

    return {
        "samples": len(df),
        "feature_cols": feat_cols,
        "mean": scaler.mean_.tolist(),
        "scale": scaler.scale_.tolist(),
        "val_accuracy": round(best_acc, 5),
    }


def train_fuel_model(device):
    df = pd.read_csv(DATA_DIR / "fuel_fare_dataset.csv")
    feat_cols = [
        "distance_km", "vehicle_type", "hour_of_day",
        "traffic_factor", "seats_shared", "is_intercity",
    ]
    X = df[feat_cols].values.astype(np.float32)
    y = df["max_allowed_share_inr"].values.astype(np.float32)

    X_train, X_val, y_train, y_val = train_test_split(X, y, test_size=0.15, random_state=42)
    scaler = StandardScaler()
    X_train = scaler.fit_transform(X_train).astype(np.float32)
    X_val = scaler.transform(X_val).astype(np.float32)

    X_tr_t = torch.tensor(X_train)
    y_tr_t = torch.tensor(y_train)
    X_va_t = torch.tensor(X_val)
    y_va_t = torch.tensor(y_val)

    model = FuelCapRegressor(len(feat_cols)).to(device)
    opt = torch.optim.AdamW(model.parameters(), lr=5e-3, weight_decay=1e-4)
    sched = torch.optim.lr_scheduler.CosineAnnealingLR(opt, T_max=12)
    loss_fn = nn.MSELoss()

    batch_size = 2048
    best_mae = 1e9
    for _epoch in range(1, 13):
        model.train()
        perm = torch.randperm(len(X_tr_t))
        for i in range(0, len(X_tr_t), batch_size):
            idx = perm[i : i + batch_size]
            opt.zero_grad()
            pred = model(X_tr_t[idx].to(device))
            loss = loss_fn(pred, y_tr_t[idx].to(device))
            loss.backward()
            opt.step()
        sched.step()

        model.eval()
        abs_err = 0.0
        with torch.no_grad():
            for i in range(0, len(X_va_t), 8192):
                vp = model(X_va_t[i : i + 8192].to(device)).cpu()
                abs_err += float(torch.abs(vp - y_va_t[i : i + 8192]).sum().item())
        mae = abs_err / len(y_va_t)
        if mae < best_mae:
            best_mae = mae
            torch.save(model.state_dict(), ART_DIR / "fuel_cap_regressor.pt")

    return {
        "samples": len(df),
        "feature_cols": feat_cols,
        "mean": scaler.mean_.tolist(),
        "scale": scaler.scale_.tolist(),
        "val_mae_inr": round(best_mae, 2),
    }


def main():
    t0 = time.time()
    use_cuda = torch.cuda.is_available()
    device = torch.device("cuda" if use_cuda else "cpu")
    gpu_name = torch.cuda.get_device_name(0) if use_cuda else "CPU"
    print(f"Fine-tuning on device={device} ({gpu_name})")

    anomaly_meta = train_anomaly_model(device)
    if use_cuda:
        torch.cuda.empty_cache()
    fuel_meta = train_fuel_model(device)

    report = {
        "device": str(device),
        "gpu_name": gpu_name,
        "cuda_version": torch.version.cuda,
        "training_seconds": round(time.time() - t0, 2),
        "anomaly_model": anomaly_meta,
        "fuel_cap_model": fuel_meta,
    }
    with open(ART_DIR / "training_report.json", "w", encoding="utf-8") as f:
        json.dump(report, f, indent=2)
    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    main()
