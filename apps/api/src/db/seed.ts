import "dotenv/config";
import fs from "node:fs";
import path from "node:path";
import { Pool } from "pg";
import { ensureCorridorTemplates, generateSeedBundle } from "./seed/generateDataset.js";
import { expandSeedBundle, seedPostgresDatabase, type ExpandedMockDb } from "./seed/loader.js";

const MOCK_FILE = path.resolve(process.cwd(), "data/mock-db.json");
const USE_MOCK_DB = process.env.USE_MOCK_DB !== "false";

function mergeById<T extends { id: string }>(existing: T[], incoming: T[]): { merged: T[]; added: number } {
  const seen = new Set(existing.map((x) => x.id));
  const toAdd = incoming.filter((x) => !seen.has(x.id));
  return { merged: [...existing, ...toAdd], added: toAdd.length };
}

async function seed() {
  const refresh = process.argv.includes("--refresh-osrm");
  console.log(`Starting RouteShare idempotent seed (USE_MOCK_DB=${USE_MOCK_DB})...`);

  const templates = await ensureCorridorTemplates(refresh);
  const bundle = await generateSeedBundle(false);
  const expanded = expandSeedBundle(templates, bundle);

  if (!USE_MOCK_DB && process.env.DATABASE_URL) {
    const pool = new Pool({ connectionString: process.env.DATABASE_URL });
    try {
      await seedPostgresDatabase(pool, expanded);
      const tables = [
        "users",
        "kyc_verifications",
        "emergency_contacts",
        "rides",
        "ride_bookings",
        "ride_messages",
        "safety_events",
        "trust_reviews",
      ];
      for (const tbl of tables) {
        const { rows } = await pool.query(`SELECT COUNT(*)::int AS cnt FROM ${tbl}`);
        console.log(`  Postgres ${tbl}: ${rows[0].cnt} rows`);
      }
      return;
    } finally {
      await pool.end();
    }
  }

  let current: ExpandedMockDb = {
    users: [],
    kyc: [],
    contacts: [],
    rides: [],
    bookings: [],
    messages: [],
    safetyEvents: [],
    reviews: [],
  };

  if (fs.existsSync(MOCK_FILE) && !process.argv.includes("--reset")) {
    try {
      current = JSON.parse(fs.readFileSync(MOCK_FILE, "utf8")) as ExpandedMockDb;
    } catch {
      // regenerate cleanly
    }
  }

  const u = mergeById(current.users || [], expanded.users);
  const k = mergeById(current.kyc || [], expanded.kyc);
  const c = mergeById(current.contacts || [], expanded.contacts);
  const r = mergeById(current.rides || [], expanded.rides);
  const b = mergeById(current.bookings || [], expanded.bookings);
  const m = mergeById(current.messages || [], expanded.messages);
  const s = mergeById(current.safetyEvents || [], expanded.safetyEvents);
  const rv = mergeById(current.reviews || [], expanded.reviews);

  const nextDb: ExpandedMockDb = {
    users: u.merged,
    kyc: k.merged,
    contacts: c.merged,
    rides: r.merged,
    bookings: b.merged,
    messages: m.merged,
    safetyEvents: s.merged,
    reviews: rv.merged,
  };

  fs.mkdirSync(path.dirname(MOCK_FILE), { recursive: true });
  fs.writeFileSync(MOCK_FILE, JSON.stringify(nextDb), "utf8");

  const intracityCount = nextDb.rides.filter((x) => x.tripType === "intracity").length;
  const intercityCount = nextDb.rides.filter((x) => x.tripType === "intercity").length;

  console.log("Seeded RouteShare mock DB summary:");
  console.log(`  users:              ${nextDb.users.length} (+${u.added} new)`);
  console.log(`  kyc_verifications:  ${nextDb.kyc.length} (+${k.added} new)`);
  console.log(`  emergency_contacts: ${nextDb.contacts.length} (+${c.added} new)`);
  console.log(`  rides:              ${nextDb.rides.length} (+${r.added} new) [${intracityCount} intracity, ${intercityCount} intercity]`);
  console.log(`  ride_bookings:      ${nextDb.bookings.length} (+${b.added} new)`);
  console.log(`  ride_messages:      ${nextDb.messages.length} (+${m.added} new)`);
  console.log(`  safety_events:      ${nextDb.safetyEvents.length} (+${s.added} new)`);
  console.log(`  trust_reviews:      ${nextDb.reviews.length} (+${rv.added} new)`);
}

seed().catch((err) => {
  console.error("Seed failed:", err);
  process.exit(1);
});
