"use client";
import { useRef, useState } from "react";
import { motion } from "framer-motion";
import { CheckCircle2, Lock } from "lucide-react";

interface PinOtpPadProps {
  expectedPin?: string;
  verified: boolean;
  onVerify: (pin: string) => Promise<boolean>;
}

export default function PinOtpPad({ expectedPin, verified, onVerify }: PinOtpPadProps) {
  const [digits, setDigits] = useState(["", "", "", ""]);
  const [shake, setShake] = useState(false);
  const [busy, setBusy] = useState(false);
  const refs = [useRef<HTMLInputElement>(null), useRef<HTMLInputElement>(null), useRef<HTMLInputElement>(null), useRef<HTMLInputElement>(null)];

  const handleChange = async (idx: number, val: string) => {
    const clean = val.replace(/\D/g, "").slice(-1);
    const next = [...digits];
    next[idx] = clean;
    setDigits(next);

    if (clean && idx < 3) {
      refs[idx + 1].current?.focus();
    }

    if (next.every((d) => d.length === 1)) {
      setBusy(true);
      const ok = await onVerify(next.join(""));
      setBusy(false);
      if (!ok) {
        setShake(true);
        setTimeout(() => setShake(false), 450);
      }
    }
  };

  if (verified) {
    return (
      <div className="rounded-xl border border-[#16A34A]/40 bg-[#DCFCE7] dark:bg-[#16A34A]/15 p-3 flex items-center gap-2 text-xs font-semibold text-[#16A34A]">
        <CheckCircle2 className="w-4 h-4" />
        Boarding PIN Verified — Trip Active
      </div>
    );
  }

  return (
    <div className="rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)] p-3 space-y-2">
      <div className="flex items-center justify-between text-xs">
        <span className="font-semibold flex items-center gap-1.5">
          <Lock className="w-3.5 h-3.5 text-[#0F766E]" /> Enter 4-Digit Boarding PIN
        </span>
        {expectedPin && (
          <span className="tabular-nums text-[11px] font-bold text-[#0F766E]">
            Your PIN: {expectedPin}
          </span>
        )}
      </div>

      <motion.div
        animate={shake ? { x: [-6, 6, -5, 5, 0] } : {}}
        transition={{ duration: 0.35 }}
        className="flex items-center gap-2"
      >
        {digits.map((d, idx) => (
          <input
            key={idx}
            ref={refs[idx]}
            value={d}
            disabled={busy}
            inputMode="numeric"
            maxLength={1}
            onChange={(e) => handleChange(idx, e.target.value)}
            className="w-11 h-11 text-center text-lg font-extrabold tabular-nums rounded-xl border border-[var(--border-soft)] bg-[var(--bg-card)] focus:border-[#0F766E] outline-none"
          />
        ))}
      </motion.div>
    </div>
  );
}
