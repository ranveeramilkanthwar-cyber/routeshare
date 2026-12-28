import { Router } from "express";
import multer from "multer";
import { kycVerifySchema, reviewSchema } from "@routeshare/shared";
import { dbStore } from "../db/store.js";
import { requireAuth, type AuthRequest } from "../middleware/auth.js";
import { generateTrustSummary, parseNaturalLanguageIntent, verifyMultimodalKyc } from "../services/gemini.js";

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024 } });

export const aiRouter = Router();

aiRouter.post("/parse-intent", async (req, res) => {
  const query = String(req.body?.query || "").trim();
  if (!query) {
    res.status(400).json({ error: "Query text required" });
    return;
  }
  const parsed = await parseNaturalLanguageIntent(query);
  res.json(parsed);
});

export const kycRouter = Router();

kycRouter.post("/verify", requireAuth, upload.single("documentFile"), async (req: AuthRequest, res) => {
  const parsed = kycVerifySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || "Invalid KYC fields" });
    return;
  }
  const user = await dbStore.findUserById(req.userId!);
  if (!user) {
    res.status(404).json({ error: "User not found" });
    return;
  }

  const verification = await verifyMultimodalKyc({
    fullName: user.fullName,
    docType: parsed.data.docType,
    docNumber: parsed.data.docNumber,
    vehicleType: parsed.data.vehicleType,
    vehicleNumber: parsed.data.vehicleNumber,
    selfieBase64: parsed.data.selfieBase64,
  });

  const saved = await dbStore.saveKycVerification({
    userId: user.id,
    docType: parsed.data.docType,
    maskedDocRef: verification.maskedDocRef,
    vehicleType: parsed.data.vehicleType,
    vehicleNumber: parsed.data.vehicleNumber,
    vehicleModel: parsed.data.vehicleModel,
    selfieMatchScore: verification.selfieMatchScore,
    geminiVerificationJson: verification.verdict,
    status: "verified",
  });

  res.json({ kyc: saved, verdict: verification.verdict });
});

export const reviewsRouter = Router();

reviewsRouter.post("/", requireAuth, async (req: AuthRequest, res) => {
  const parsed = reviewSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || "Invalid review" });
    return;
  }
  const aiSummary = await generateTrustSummary({
    rating: parsed.data.rating,
    tags: parsed.data.tags,
    comment: parsed.data.comment,
  });
  const review = await dbStore.addReview({
    rideId: parsed.data.rideId,
    reviewerId: req.userId!,
    revieweeId: parsed.data.revieweeId,
    rating: parsed.data.rating,
    tags: parsed.data.tags,
    comment: parsed.data.comment,
    aiSummary,
  });
  res.status(201).json({ review });
});
