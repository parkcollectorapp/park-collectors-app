import { Router } from "express";
import { bucketsTable, collectorProfilesTable, db, pool } from "@workspace/db";
import { eq } from "drizzle-orm";
import { currentUserId } from "../lib/collectorAccess";
import { getMembership } from "../lib/membershipAccess";
import { loadCatalogDesigns } from "../lib/catalogDesignStore";

const router = Router();
router.use("/membership", (_req, res, next) => {
  res.setHeader("Cache-Control", "private, no-store");
  next();
});

router.get("/membership/status", async (_req, res) => {
  const [{ rows: [row] }, { groupCatalogRecords }, catalogRows] = await Promise.all([
    pool.query("SELECT count(*)::int AS count FROM collector_profiles"),
    loadCatalogDesigns(),
    db.select().from(bucketsTable),
  ]);
  res.json({
    profileCount: row.count, freeYearLimit: 0, freeYearSpotsLeft: 0,
    monthlyPrice: "$0", checkoutAvailable: false,
    catalogCount: groupCatalogRecords(catalogRows).length,
    plans: {
      monthly: { available: false, price: "$0", trialDays: 0 },
      annual: { available: false, price: "$0", term: "Unlimited" },
      threeYear: { available: false, price: "$0", term: "Unlimited" },
    },
  });
});

router.get("/membership/me", async (req, res) => {
  const id = currentUserId(req);
  if (!id) { res.status(401).json({ error: "Sign in is required." }); return; }
  const [profile] = await db.select().from(collectorProfilesTable).where(eq(collectorProfilesTable.id, id));
  if (!profile?.groupConfirmed) {
    res.status(403).json({ error: "Complete your collector profile first." }); return;
  }
  res.json(await getMembership(id));
});

// Also disable legacy callers and saved checkout links, not just visible buttons.
for (const path of ["checkout", "verify", "portal"]) {
  router.post(`/membership/${path}`, (_req, res) => {
    res.status(410).json({ error: "Membership is free for everyone. No subscription or membership payment is required." });
  });
}

export default router;
