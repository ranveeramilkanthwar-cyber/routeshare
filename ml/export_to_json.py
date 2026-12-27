import json
from pathlib import Path
import torch

BASE = Path(__file__).parent
ART = BASE / "artifacts"
OUT = BASE.parent / "frontend" / "src" / "ml" / "weights.json"
OUT.parent.mkdir(parents=True, exist_ok=True)

with open(ART / "training_report.json", "r", encoding="utf-8") as f:
    report = json.load(f)

anom_sd = torch.load(ART / "route_anomaly_net.pt", map_location="cpu", weights_only=True)
fuel_sd = torch.load(ART / "fuel_cap_regressor.pt", map_location="cpu", weights_only=True)

def sd_to_json(sd):
    return {k: v.tolist() for k, v in sd.items()}

payload = {
    "gpu": report["gpu_name"],
    "cuda_version": report["cuda_version"],
    "anomaly": {
        "mean": report["anomaly_model"]["mean"],
        "scale": report["anomaly_model"]["scale"],
        "val_accuracy": report["anomaly_model"]["val_accuracy"],
        "weights": sd_to_json(anom_sd),
    },
    "fuel_cap": {
        "mean": report["fuel_cap_model"]["mean"],
        "scale": report["fuel_cap_model"]["scale"],
        "val_mae_inr": report["fuel_cap_model"]["val_mae_inr"],
        "weights": sd_to_json(fuel_sd),
    },
}

with open(OUT, "w", encoding="utf-8") as f:
    json.dump(payload, f)

print(f"Exported GPU weights to {OUT} ({OUT.stat().st_size} bytes)")
