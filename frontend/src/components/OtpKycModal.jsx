import { useEffect, useRef, useState } from "react";
import { ShieldCheck, Smartphone, Camera, FileCheck2, X, UserPlus, LogIn } from "lucide-react";
import { db } from "../utils/database";

export default function OtpKycModal({ t, open, onClose, user, onAuthenticated }) {
  const [mode, setMode] = useState("login"); // 'login' | 'register'
  const [step, setStep] = useState(user?.phone ? "kyc" : "credentials");
  const [phone, setPhone] = useState(user?.phone || "+919876543210");
  const [fullName, setFullName] = useState(user?.name || "Aarav Deshmukh");
  const [homeDistrict, setHomeDistrict] = useState(user?.homeDistrict || "Pune");
  const [guardianPhone, setGuardianPhone] = useState(user?.guardianPhone || "+919822001122");
  const [generatedOtp, setGeneratedOtp] = useState("");
  const [otpInput, setOtpInput] = useState("");
  const [docType, setDocType] = useState("Driving License");
  const [docNumber, setDocNumber] = useState("MH1220220048192");
  const [docFileName, setDocFileName] = useState("");
  const [vehicleRc, setVehicleRc] = useState("MH-12-RS-2026");
  const [selfieCaptured, setSelfieCaptured] = useState(false);
  const [cameraActive, setCameraActive] = useState(false);
  const [error, setError] = useState("");
  const videoRef = useRef(null);
  const streamRef = useRef(null);

  useEffect(() => {
    return () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((tr) => tr.stop());
      }
    };
  }, []);

  const handleCaptureSelfie = async () => {
    if (cameraActive && streamRef.current) {
      streamRef.current.getTracks().forEach((tr) => tr.stop());
      streamRef.current = null;
      setCameraActive(false);
      setSelfieCaptured(true);
      return;
    }
    if (navigator.mediaDevices?.getUserMedia) {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "user" } });
        streamRef.current = stream;
        setCameraActive(true);
        setTimeout(() => {
          if (videoRef.current) videoRef.current.srcObject = stream;
        }, 80);
        return;
      } catch {
        // Fallback if camera permission denied / unavailable
      }
    }
    setSelfieCaptured(true);
  };

  if (!open) return null;

  const handleSendOtp = async (e) => {
    e.preventDefault();
    const cleaned = phone.replace(/\s+/g, "");
    if (!/^\+?[0-9]{10,14}$/.test(cleaned)) {
      setError("Enter a valid 10–14 digit mobile number.");
      return;
    }
    const existing = await db.findUserByPhone(cleaned);
    if (mode === "login" && !existing) {
      setError("No account found for this number. Please switch to Register first.");
      setMode("register");
      return;
    }
    const code = String(Math.floor(100000 + Math.random() * 900000));
    setGeneratedOtp(code);
    setOtpInput(code);
    setError("");
    setStep("otp");
  };

  const handleVerifyOtp = async (e) => {
    e.preventDefault();
    if (otpInput.trim() !== generatedOtp) {
      setError("Invalid OTP. Check the verification code preview.");
      return;
    }
    setError("");
    const cleaned = phone.replace(/\s+/g, "");
    const existing = await db.findUserByPhone(cleaned);
    if (mode === "login" && existing?.kycVerified) {
      await db.saveUser(existing);
      onAuthenticated(existing);
      onClose();
      return;
    }
    setStep("kyc");
  };

  const handleCompleteKyc = async (e) => {
    e.preventDefault();
    if (docNumber.trim().length < 6 || !selfieCaptured) {
      setError("Provide a valid ID number and capture a live selfie match.");
      return;
    }
    const cleaned = phone.replace(/\s+/g, "");
    const profile = {
      phone: cleaned,
      name: fullName,
      homeDistrict,
      guardianPhone,
      kycVerified: true,
      selfieMatched: true,
      docType,
      docNumber,
      vehicleRc,
      createdAt: new Date().toISOString(),
    };
    await db.saveUser(profile);
    onAuthenticated(profile);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-[1000] flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm">
      <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-slate-900 p-6 shadow-2xl text-slate-100">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2 text-emerald-400 font-semibold">
            <ShieldCheck className="w-5 h-5" />
            <span>{t.authTitle}</span>
          </div>
          <button onClick={onClose} className="text-slate-400 hover:text-white">
            <X className="w-5 h-5" />
          </button>
        </div>

        {step === "credentials" && (
          <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-slate-950 p-1 mb-4 border border-slate-800">
            <button
              type="button"
              onClick={() => setMode("login")}
              className={`flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-semibold transition ${
                mode === "login" ? "bg-emerald-500 text-slate-950" : "text-slate-400 hover:text-white"
              }`}
            >
              <LogIn className="w-3.5 h-3.5" /> {t.loginTab}
            </button>
            <button
              type="button"
              onClick={() => setMode("register")}
              className={`flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-semibold transition ${
                mode === "register" ? "bg-emerald-500 text-slate-950" : "text-slate-400 hover:text-white"
              }`}
            >
              <UserPlus className="w-3.5 h-3.5" /> {t.registerTab}
            </button>
          </div>
        )}

        {error && (
          <div className="mb-3 rounded-lg bg-rose-500/15 border border-rose-500/40 px-3 py-2 text-xs text-rose-300">
            {error}
          </div>
        )}

        {step === "credentials" && (
          <form onSubmit={handleSendOtp} className="space-y-3">
            {mode === "register" && (
              <>
                <div>
                  <label className="block text-xs text-slate-300 mb-1">{t.fullNameLabel}</label>
                  <input
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    required
                    className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white outline-none"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-xs text-slate-300 mb-1">{t.homeDistrictLabel}</label>
                    <input
                      value={homeDistrict}
                      onChange={(e) => setHomeDistrict(e.target.value)}
                      className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-slate-300 mb-1">{t.guardianPhoneLabel}</label>
                    <input
                      value={guardianPhone}
                      onChange={(e) => setGuardianPhone(e.target.value)}
                      className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white outline-none"
                    />
                  </div>
                </div>
              </>
            )}

            <div>
              <label className="block text-xs text-slate-300 mb-1">{t.mobileLabel}</label>
              <div className="flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5">
                <Smartphone className="w-4 h-4 text-slate-400" />
                <input
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="w-full bg-transparent text-sm text-white outline-none"
                  placeholder="+91 9876543210"
                />
              </div>
            </div>

            <button
              type="submit"
              className="w-full rounded-xl bg-emerald-500 py-2.5 text-sm font-semibold text-slate-950 hover:bg-emerald-400 transition"
            >
              {t.sendOtpBtn}
            </button>
          </form>
        )}

        {step === "otp" && (
          <form onSubmit={handleVerifyOtp} className="space-y-4">
            <div className="rounded-xl bg-sky-500/10 border border-sky-500/30 p-3 text-xs text-sky-300">
              {t.otpSentMsg} <strong>{phone}</strong> ({t.otpPreview}: <strong>{generatedOtp}</strong>)
            </div>
            <div>
              <label className="block text-xs text-slate-300 mb-1">{t.enterOtpLabel}</label>
              <input
                value={otpInput}
                onChange={(e) => setOtpInput(e.target.value)}
                maxLength={6}
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-center text-lg tracking-widest text-white outline-none"
              />
            </div>
            <button
              type="submit"
              className="w-full rounded-xl bg-emerald-500 py-2.5 text-sm font-semibold text-slate-950 hover:bg-emerald-400 transition"
            >
              {t.verifyOtpBtn}
            </button>
          </form>
        )}

        {step === "kyc" && (
          <form onSubmit={handleCompleteKyc} className="space-y-3">
            <p className="text-xs text-slate-400">{t.kycDesc}</p>
            <div>
              <label className="block text-xs text-slate-300 mb-1">{t.fullNameLabel}</label>
              <input
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white outline-none"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-xs text-slate-300 mb-1">{t.docTypeLabel}</label>
                <select
                  value={docType}
                  onChange={(e) => setDocType(e.target.value)}
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-2.5 py-2 text-xs text-white outline-none"
                >
                  <option>Driving License</option>
                  <option>Aadhaar Card</option>
                  <option>Vehicle RC</option>
                </select>
              </div>
              <div>
                <label className="block text-xs text-slate-300 mb-1">{t.docNumberLabel}</label>
                <input
                  value={docNumber}
                  onChange={(e) => setDocNumber(e.target.value)}
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-2.5 py-2 text-xs text-white outline-none"
                />
              </div>
            </div>

              <div>
                <label className="block text-xs text-slate-300 mb-1">Vehicle RC (Optional for Passengers)</label>
                <input
                  value={vehicleRc}
                  onChange={(e) => setVehicleRc(e.target.value)}
                  placeholder="MH-12-AB-1234"
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-2.5 py-2 text-xs text-white outline-none"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-300 mb-1">Upload Gov ID / RC Photo</label>
                <label className="flex items-center justify-center rounded-xl border border-dashed border-slate-700 bg-slate-950 px-2.5 py-2 text-[11px] text-slate-300 cursor-pointer hover:border-emerald-500/60 truncate">
                  <span>{docFileName ? `✓ ${docFileName}` : "Upload ID / RC Image"}</span>
                  <input
                    type="file"
                    accept="image/*,.pdf"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) setDocFileName(f.name);
                    }}
                  />
                </label>
              </div>

            {cameraActive && (
              <div className="rounded-xl overflow-hidden border border-emerald-500/50 bg-black">
                <video ref={videoRef} autoPlay playsInline muted className="w-full h-36 object-cover" />
              </div>
            )}

            <button
              type="button"
              onClick={handleCaptureSelfie}
              className={`w-full flex items-center justify-center gap-2 rounded-xl border py-2.5 text-xs font-medium transition ${
                selfieCaptured
                  ? "border-emerald-500/60 bg-emerald-500/15 text-emerald-300"
                  : "border-slate-700 bg-slate-950 text-slate-300 hover:border-slate-500"
              }`}
            >
              {cameraActive ? (
                <>
                  <Camera className="w-4 h-4 text-emerald-400" /> Snap & Match Live Selfie
                </>
              ) : selfieCaptured ? (
                <>
                  <FileCheck2 className="w-4 h-4" /> {t.selfieMatchedMsg}
                </>
              ) : (
                <>
                  <Camera className="w-4 h-4" /> {t.captureSelfieBtn}
                </>
              )}
            </button>

            <button
              type="submit"
              className="w-full rounded-xl bg-emerald-500 py-2.5 text-sm font-semibold text-slate-950 hover:bg-emerald-400 transition"
            >
              {t.completeKycBtn}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
