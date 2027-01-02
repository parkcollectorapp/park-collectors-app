/**
 * Seed the Printify print-on-demand listings (the two tees and the
 * trucker hat) into the marketplace.
 *
 * Run from artifacts/api-server after the Printify patch is deployed:
 *   pnpm exec tsx scripts/seedPrintifyTees.ts
 *
 * Requires DATABASE_URL, PRINTIFY_API_TOKEN and PRINTIFY_SHOP_ID in env.
 * This is a thin wrapper: the seed itself lives in
 * src/lib/printifySeed.ts, shared with the internal printify-setup job
 * (POST /api/internal/printify-setup/run), which performs the same seed
 * from inside the deployed API — prefer the job when no server shell is
 * available. Both paths are idempotent: a product that already has a
 * printify_products row is skipped.
 */
import { pool } from "@workspace/db";
import { createPrintifyClient } from "../src/lib/printifyClient";
import { PRINTIFY_SHOP_ID_DEFAULT, printifyAdminEmail, seedPrintifyTees } from "../src/lib/printifySeed";

const SHOP_ID = process.env["PRINTIFY_SHOP_ID"] ?? PRINTIFY_SHOP_ID_DEFAULT;
const ADMIN_EMAIL = printifyAdminEmail();

async function main() {
  const token = process.env["PRINTIFY_API_TOKEN"];
  if (!token) throw new Error("PRINTIFY_API_TOKEN is not set.");
  if (!process.env["DATABASE_URL"]) throw new Error("DATABASE_URL is not set.");
  const client = createPrintifyClient({ token });
  const db = await pool.connect();
  try {
    await seedPrintifyTees({
      db,
      client,
      shopId: SHOP_ID,
      adminEmail: ADMIN_EMAIL,
      log: message => console.log(message),
    });
    console.log("Done. Verify the listings in the marketplace feed before announcing.");
  } finally {
    db.release();
    await pool.end();
  }
}

main().catch(error => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
