"use client";
import { useRef, useState } from "react";
import { motion } from "framer-motion";
import { Camera, CheckCircle2, FileCheck2, ShieldCheck, Upload } from "lucide-react";
import { api } from "@/lib/api";
import { useAppStore } from "@/store/useAppStore";

export default function KycVerifyPage() {
  const { user, setAuth, token, setAuthOpen, showToast } = useAppStore();
  const [step, setStep] = useState(1);
  const [docType, setDocType] = useState<"Driving License" | "Aadhaar" | "Vehicle RC">("Driving License");
  const [docNumber, setDocNumber] = useState("MH122026004821");
  const [vehicleType, setVehicleType] = useState<"car" | "bike" | "none">("car");
  const [vehicleNumber, setVehicleNumber] = useState("MH-12-RS-4821");
  const [vehicleModel, setVehicleModel] = useState("Tata Nexon EV");
  const [docFile, setDocFile] = useState<File | null>(null);
  const [selfieData, setSelfieData] = useState("");
  const [camOn, setCamOn] = useState(false);
  const [verdict, setVerdict] = useState<{ summary: string; engine: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const toggleSelfieCam = async () => {
    if (camOn && videoRef.current && streamRef.current) {
      const canvas = document.createElement("canvas");
      canvas.width = 320;
      canvas.height = 240;
      canvas.getContext("2d")?.drawImage(videoRef.current, 0, 0, 320, 240);
      setSelfieData(canvas.toDataURL("image/jpeg", 0.7));
      streamRef.current.getTracks().forEach((t) => t.stop());
      setCamOn(false);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "user" } });
      streamRef.current = stream;
      setCamOn(true);
      setTimeout(() => {
        if (videoRef.current) videoRef.current.srcObject = stream;
      }, 60);
    } catch {
      setSelfieData("data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==");
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      setAuthOpen(true);
      showToast("Please sign in first");
      return;
    }
    setBusy(true);
    try {
      const fd = new FormData();
      fd.append("docType", docType);
      fd.append("docNumber", docNumber);
      fd.append("vehicleType", vehicleType);
      fd.append("vehicleNumber", vehicleNumber);
      fd.append("vehicleModel", vehicleModel);
      fd.append("selfieBase64", selfieData || "demo-live-selfie-captured");
      if (docFile) fd.append("documentFile", docFile);

      const res = await api.kyc.verify(fd);
      setVerdict(res.verdict);
      setStep(3);
      setAuth({ ...user, kycStatus: "verified" }, token);
      showToast("Multimodal KYC Verified!");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "KYC verification failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="max-w-2xl mx-auto px-4 py-8 space-y-6">
      <div className="rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-card)] p-6 space-y-5">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-xl font-extrabold flex items-center gap-2">
              <ShieldCheck className="w-6 h-6 text-[#0F766E]" /> Dual-Sided Multimodal KYC
            </h1>
            <p className="text-xs text-[var(--text-muted)] mt-1">
              Government ID & Vehicle RC references are masked before persistence—zero raw ID storage.
            </p>
          </div>
          <span className="text-xs font-bold text-[#0F766E]">Step {step}/3</span>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-[var(--text-muted)] mb-1">ID Document Type</label>
              <select
                value={docType}
                onChange={(e) => setDocType(e.target.value as typeof docType)}
                className="w-full rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)] px-3 py-2 text-xs outline-none"
              >
                <option>Driving License</option>
                <option>Aadhaar</option>
                <option>Vehicle RC</option>
              </select>
            </div>
            <div>
              <label className="block text-xs text-[var(--text-muted)] mb-1">ID Number (Masked on Save)</label>
              <input
                value={docNumber}
                onChange={(e) => setDocNumber(e.target.value)}
                className="w-full rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)] px-3 py-2 text-xs outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2">
            <select
              value={vehicleType}
              onChange={(e) => setVehicleType(e.target.value as typeof vehicleType)}
              className="rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)] px-2.5 py-2 text-xs outline-none"
            >
              <option value="car">Car</option>
              <option value="bike">Bike</option>
              <option value="none">Passenger Only</option>
            </select>
            <input
              value={vehicleNumber}
              onChange={(e) => setVehicleNumber(e.target.value)}
              placeholder="Plate MH-12-..."
              className="rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)] px-2.5 py-2 text-xs outline-none"
            />
            <input
              value={vehicleModel}
              onChange={(e) => setVehicleModel(e.target.value)}
              placeholder="Vehicle Model"
              className="rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)] px-2.5 py-2 text-xs outline-none"
            />
          </div>

          <label className="flex items-center justify-center gap-2 rounded-xl border border-dashed border-[var(--border-soft)] bg-[var(--bg-canvas)] p-3 text-xs cursor-pointer hover:border-[#0F766E]">
            <Upload className="w-4 h-4 text-[#0F766E]" />
            <span>{docFile ? `Uploaded: ${docFile.name}` : "Upload Masked Demo DL / ID / RC Image"}</span>
            <input type="file" accept="image/*,.pdf" className="hidden" onChange={(e) => setDocFile(e.target.files?.[0] || null)} />
          </label>

          {camOn && (
            <div className="rounded-xl overflow-hidden border border-[#0F766E]">
              <video ref={videoRef} autoPlay playsInline muted className="w-full h-44 object-cover" />
            </div>
          )}

          <button
            type="button"
            onClick={() => {
              setStep(2);
              toggleSelfieCam();
            }}
            className={`w-full flex items-center justify-center gap-2 rounded-xl border py-2.5 text-xs font-semibold ${
              selfieData ? "border-[#16A34A] bg-[#DCFCE7] text-[#16A34A]" : "border-[var(--border-soft)] bg-[var(--bg-canvas)]"
            }`}
          >
            {camOn ? (
              <>
                <Camera className="w-4 h-4" /> Capture Live Selfie Now
              </>
            ) : selfieData ? (
              <>
                <FileCheck2 className="w-4 h-4" /> Live Selfie Captured ✓
              </>
            ) : (
              <>
                <Camera className="w-4 h-4" /> Start Pre-Ride Live Selfie Match
              </>
            )}
          </button>

          <motion.button
            whileTap={{ scale: 0.97 }}
            type="submit"
            disabled={busy}
            className="w-full rounded-xl bg-[#0F766E] hover:bg-[#0D9488] py-3 text-sm font-bold text-white transition"
          >
            {busy ? "Running Gemini Multimodal Check..." : "Verify Identity & Vehicle"}
          </motion.button>
        </form>

        {verdict && (
          <div className="rounded-xl border border-[#16A34A]/40 bg-[#DCFCE7] dark:bg-[#16A34A]/15 p-4 text-xs text-[#16A34A] space-y-1">
            <div className="font-bold flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4" /> Verification Verdict ({verdict.engine})
            </div>
            <p>{verdict.summary}</p>
          </div>
        )}
      </div>
    </div>
  );
}
