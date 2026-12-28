import { Router } from "express";
import bcrypt from "bcryptjs";
import { contactSchema, loginSchema, registerSchema } from "@routeshare/shared";
import { dbStore } from "../db/store.js";
import { requireAuth, signAuthToken, type AuthRequest } from "../middleware/auth.js";

export const authRouter = Router();

authRouter.post("/register", async (req, res) => {
  const parsed = registerSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || "Invalid input" });
    return;
  }
  const existing = await dbStore.findUserByEmail(parsed.data.email);
  if (existing) {
    res.status(409).json({ error: "Account with this email already exists" });
    return;
  }
  const passwordHash = await bcrypt.hash(parsed.data.password, 10);
  const user = await dbStore.createUser({
    fullName: parsed.data.fullName,
    email: parsed.data.email,
    phone: parsed.data.phone,
    passwordHash,
    gender: parsed.data.gender,
    role: parsed.data.role,
  });
  const token = signAuthToken(user.id);
  res.status(201).json({ token, user });
});

authRouter.post("/login", async (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Valid email and password required" });
    return;
  }
  const stored = await dbStore.findUserByEmail(parsed.data.email);
  if (!stored || !(await bcrypt.compare(parsed.data.password, stored.passwordHash))) {
    res.status(401).json({ error: "Invalid email or password" });
    return;
  }
  const { passwordHash: _pw, ...user } = stored;
  const token = signAuthToken(user.id);
  res.json({ token, user });
});

authRouter.get("/me", requireAuth, async (req: AuthRequest, res) => {
  const user = await dbStore.findUserById(req.userId!);
  if (!user) {
    res.status(404).json({ error: "User not found" });
    return;
  }
  const [contacts, reviews, bookings] = await Promise.all([
    dbStore.listContacts(user.id),
    dbStore.listReviewsForUser(user.id),
    dbStore.listBookingsForUser(user.id),
  ]);
  res.json({ user, contacts, reviews, bookings });
});

authRouter.put("/profile", requireAuth, async (req: AuthRequest, res) => {
  const updated = await dbStore.updateUserProfile(req.userId!, req.body || {});
  if (!updated) {
    res.status(404).json({ error: "User not found" });
    return;
  }
  res.json({ user: updated });
});

export const contactsRouter = Router();

contactsRouter.get("/", requireAuth, async (req: AuthRequest, res) => {
  const contacts = await dbStore.listContacts(req.userId!);
  res.json({ contacts });
});

contactsRouter.post("/", requireAuth, async (req: AuthRequest, res) => {
  const parsed = contactSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || "Invalid contact" });
    return;
  }
  const contact = await dbStore.addContact(req.userId!, parsed.data);
  res.status(201).json({ contact });
});

contactsRouter.delete("/:id", requireAuth, async (req: AuthRequest, res) => {
  const ok = await dbStore.deleteContact(req.userId!, String(req.params.id));
  res.json({ deleted: ok });
});
