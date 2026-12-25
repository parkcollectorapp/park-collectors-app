import { Router, type Request, type Response } from "express";
import { pool } from "@workspace/db";
import {
  GetAdminReferralsResponse,
  GetMyReferralsResponse,
} from "@workspace/api-zod";
import { currentUserId, getAdminEmail } from "../lib/collectorAccess";
import { ensureReferralCode } from "../lib/referrals";

const router = Router();
const shareLinkFor = (code: string) => `https://buckets.herewegovacations.com/?ref=${encodeURIComponent(code)}`;
const iso = (value: Date | string) => value instanceof Date ? value.toISOString() : new Date(value).toISOString();

async function requireAdmin(req: Request, res: Response): Promise<boolean> {
  res.setHeader("Cache-Control", "private, no-store");
  if (!currentUserId(req)) {
    res.status(401).json({ error: "Sign in is required." });
    return false;
  }
  if (!await getAdminEmail(req)) {
    res.status(403).json({ error: "Owner access is required." });
    return false;
  }
  return true;
}

router.get("/collectors/me/referrals", async (req, res): Promise<void> => {
  res.setHeader("Cache-Control", "private, no-store");
  const memberId = currentUserId(req);
  if (!memberId) {
    res.status(401).json({ error: "Sign in is required." });
    return;
  }

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const { rows: [profile] } = await client.query<{ id: string; name: string }>(
      "SELECT id,name FROM collector_profiles WHERE id=$1",
      [memberId],
    );
    if (!profile) {
      await client.query("ROLLBACK");
      res.status(404).json({ error: "Collector profile not found." });
      return;
    }
    const code = await ensureReferralCode(client, profile.id, profile.name);
    const { rows } = await client.query<{ name: string; joined_at: Date | string }>(
      `SELECT referred.name,r.created_at AS joined_at
       FROM member_referrals r
       JOIN collector_profiles referred ON referred.id=r.referred_id
       WHERE r.referrer_id=$1
       ORDER BY r.created_at DESC,r.referred_id DESC`,
      [memberId],
    );
    await client.query("COMMIT");
    res.json(GetMyReferralsResponse.parse({
      code,
      shareLink: shareLinkFor(code),
      referralCount: rows.length,
      referrals: rows.map(row => ({ name: row.name, joinedAt: iso(row.joined_at) })),
    }));
  } catch (error) {
    await client.query("ROLLBACK");
    req.log?.error({ err: error }, "Could not load member referrals");
    res.status(500).json({ error: "Your referrals could not be loaded." });
  } finally {
    client.release();
  }
});

router.get("/collectors/admin/referrals", async (req, res): Promise<void> => {
  try {
    if (!await requireAdmin(req, res)) return;
    const { rows } = await pool.query<{
      referrer_id: string;
      referrer_name: string;
      code: string;
      referral_count: number;
      referred_name: string;
      joined_at: Date | string;
      latest_referral_at: Date | string;
    }>(
      `SELECT rc.member_id AS referrer_id,referrer.name AS referrer_name,rc.code,
         count(*) OVER (PARTITION BY r.referrer_id)::int AS referral_count,
         referred.name AS referred_name,r.created_at AS joined_at,
         max(r.created_at) OVER (PARTITION BY r.referrer_id) AS latest_referral_at
       FROM member_referrals r
       JOIN referral_codes rc ON rc.member_id=r.referrer_id
       JOIN collector_profiles referrer ON referrer.id=rc.member_id
       JOIN collector_profiles referred ON referred.id=r.referred_id
       ORDER BY referral_count DESC,latest_referral_at DESC,r.created_at DESC,r.referred_id DESC`,
    );
    const grouped = new Map<string, {
      referrerId: string;
      referrerName: string;
      code: string;
      referralCount: number;
      referrals: Array<{ name: string; joinedAt: string }>;
    }>();
    for (const row of rows) {
      let referrer = grouped.get(row.referrer_id);
      if (!referrer) {
        referrer = {
          referrerId: row.referrer_id,
          referrerName: row.referrer_name,
          code: row.code,
          referralCount: Number(row.referral_count),
          referrals: [],
        };
        grouped.set(row.referrer_id, referrer);
      }
      referrer.referrals.push({ name: row.referred_name, joinedAt: iso(row.joined_at) });
    }
    res.json(GetAdminReferralsResponse.parse([...grouped.values()]));
  } catch (error) {
    req.log?.error({ err: error }, "Could not load owner referrals");
    res.status(500).json({ error: "Owner referrals could not be loaded." });
  }
});

export default router;
