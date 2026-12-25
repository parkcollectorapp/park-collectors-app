import { createHash, randomInt } from "node:crypto";
import type { PoolClient } from "@workspace/db";
import { logger } from "./logger";

const REFERRAL_SUFFIX_ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
const REFERRAL_SUFFIX_LENGTH = 4;
const MAX_CODE_ATTEMPTS = 12;

export function generateReferralCode(
  name: string,
  suffix = Array.from({ length: REFERRAL_SUFFIX_LENGTH }, () =>
    REFERRAL_SUFFIX_ALPHABET[randomInt(REFERRAL_SUFFIX_ALPHABET.length)],
  ).join(""),
): string {
  const firstName = name.trim().split(/\s+/u, 1)[0] ?? "";
  const prefix = firstName.normalize("NFKD")
    .replace(/\p{Diacritic}/gu, "")
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "")
    .slice(0, 12) || "MEMBER";
  return `${prefix}-${suffix}`;
}

type ReferralCodeRow = { code: string };
type ReferralCodeClient = Pick<PoolClient, "query">;

export async function ensureReferralCode(
  client: ReferralCodeClient,
  memberId: string,
  name: string,
  nextCode: (memberName: string) => string = generateReferralCode,
): Promise<string> {
  const existing = await client.query<ReferralCodeRow>(
    "SELECT code FROM referral_codes WHERE member_id=$1",
    [memberId],
  );
  if (existing.rows[0]) return existing.rows[0].code;

  for (let attempt = 0; attempt < MAX_CODE_ATTEMPTS; attempt += 1) {
    const candidate = nextCode(name);
    const inserted = await client.query<ReferralCodeRow>(
      `INSERT INTO referral_codes(member_id,code) VALUES($1,$2)
       ON CONFLICT DO NOTHING RETURNING code`,
      [memberId, candidate],
    );
    if (inserted.rows[0]) return inserted.rows[0].code;

    const raced = await client.query<ReferralCodeRow>(
      "SELECT code FROM referral_codes WHERE member_id=$1",
      [memberId],
    );
    if (raced.rows[0]) return raced.rows[0].code;
  }
  throw new Error("Could not allocate a unique member referral code.");
}

export async function recordReferralAttribution(
  client: ReferralCodeClient,
  referredId: string,
  email: string,
  referralCode?: string,
): Promise<void> {
  const code = referralCode?.trim().toUpperCase();
  if (!code) return;
  try {
    await client.query("SAVEPOINT referral_attribution");
    const { rows: [referrer] } = await client.query<{ member_id: string }>(
      "SELECT member_id FROM referral_codes WHERE upper(code)=upper($1)",
      [code],
    );
    if (!referrer || referrer.member_id === referredId) {
      await client.query("RELEASE SAVEPOINT referral_attribution");
      return;
    }

    const emailHash = createHash("sha256")
      .update(email.trim().toLowerCase())
      .digest("hex");
    await client.query(
      `INSERT INTO member_referrals(referred_id,referrer_id,email_hash)
       VALUES($1,$2,$3) ON CONFLICT DO NOTHING`,
      [referredId, referrer.member_id, emailHash],
    );
    await client.query("RELEASE SAVEPOINT referral_attribution");
  } catch (error) {
    try {
      await client.query("ROLLBACK TO SAVEPOINT referral_attribution");
      await client.query("RELEASE SAVEPOINT referral_attribution");
    } catch (rollbackError) {
      logger.warn({ err: rollbackError }, "Could not recover the enrollment transaction after referral attribution failed");
    }
    logger.warn({ err: error }, "Referral attribution failed after profile creation");
  }
}
