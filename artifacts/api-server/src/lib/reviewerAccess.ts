import { createHash, createHmac, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { clerkClient } from "@clerk/express";
import { pool, type PoolClient } from "@workspace/db";
import { CreateReviewerSessionBody } from "@workspace/api-zod";
import { isAdminEmail } from "./collectorAccess";
import { hasAcceptedCurrentTerms } from "./memberTerms";

export const REVIEW_TICKET_SECONDS = 60 as const;
const UNAVAILABLE = "Reviewer sign-in is unavailable. Please contact the app owner.";
const INVALID = "The reviewer email or review password is incorrect.";
let activeVerifications = 0;

export class ReviewerAccessError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

export function reviewerConfiguration(): { email: string; password: string } | null {
  const email = process.env.PLAY_REVIEW_EMAIL?.trim().toLowerCase();
  const password = process.env.PLAY_REVIEW_PASSWORD;
  const parsed = CreateReviewerSessionBody.safeParse({ email, password });
  if (!parsed.success || new Set(parsed.data.password).size < 8) return null;
  return parsed.data;
}

function passwordKey(password: string, salt: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(password, salt, 64, { N: 16384, r: 8, p: 1, maxmem: 32 * 1024 * 1024 },
      (error, key) => error ? reject(error) : resolve(key));
  });
}

export async function validReviewerCredentials(
  input: { email: string; password: string },
  configured: { email: string; password: string },
) {
  const salt = randomBytes(32);
  const [entered, expected] = await Promise.all([
    passwordKey(input.password, salt), passwordKey(configured.password, salt),
  ]);
  const emailDigest = (email: string) => createHash("sha256").update(email.trim().toLowerCase()).digest();
  const emailMatches = timingSafeEqual(emailDigest(input.email), emailDigest(configured.email));
  return timingSafeEqual(entered, expected) && emailMatches;
}

type RatePool = { connect(): Promise<Pick<PoolClient, "query" | "release">> };

export async function consumeReviewerAttempt(
  database: RatePool, address: string, secret: string,
): Promise<boolean> {
  const networkKey = "network:" + createHmac("sha256", secret).update(address).digest("hex");
  const client = await database.connect();
  try {
    await client.query("BEGIN");
    // Fixed lock ordering makes both limits atomic across API instances.
    const increment = async (key: string) => {
      const { rows: [row] } = await client.query<{ attempts: number }>(
        `INSERT INTO reviewer_login_limits(key,attempts,window_started_at,updated_at)
         VALUES($1,1,now(),now())
         ON CONFLICT(key) DO UPDATE SET
         attempts=CASE WHEN reviewer_login_limits.window_started_at <= now()-interval '15 minutes'
           THEN 1 ELSE reviewer_login_limits.attempts+1 END,
         window_started_at=CASE WHEN reviewer_login_limits.window_started_at <= now()-interval '15 minutes'
           THEN now() ELSE reviewer_login_limits.window_started_at END,
         updated_at=now() RETURNING attempts`, [key],
      );
      return row.attempts;
    };
    const globalAttempts = await increment("global");
    const networkAttempts = await increment(networkKey);
    await client.query("DELETE FROM reviewer_login_limits WHERE updated_at < now()-interval '24 hours'");
    await client.query("COMMIT");
    return globalAttempts <= 100 && networkAttempts <= 20;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally { client.release(); }
}

export async function issueReviewerTicket(
  input: { email: string; password: string }, networkAddress: string,
) {
  const configuration = reviewerConfiguration();
  if (!configuration || isAdminEmail(configuration.email)) {
    throw new ReviewerAccessError(503, UNAVAILABLE);
  }
  if (!(await consumeReviewerAttempt(pool, networkAddress, configuration.password))) {
    throw new ReviewerAccessError(429, "Too many reviewer sign-in attempts. Please wait 15 minutes and try again.");
  }
  // Bound the memory cost of simultaneous scrypt requests in each process.
  if (activeVerifications >= 2) {
    throw new ReviewerAccessError(503, "Reviewer sign-in is busy. Please try again shortly.");
  }
  activeVerifications += 1;
  try {
    if (!(await validReviewerCredentials(input, configuration))) {
      throw new ReviewerAccessError(401, INVALID);
    }
    // Lookup only the configured email. Never use a caller-supplied user ID.
    // No user creation, metadata updates, role grants, or profile seeding here.
    const users = await clerkClient.users.getUserList({
      emailAddress: [configuration.email], limit: 2,
    });
    if (users.totalCount !== 1 || users.data.length !== 1) {
      throw new ReviewerAccessError(503, UNAVAILABLE);
    }
    const user = users.data[0];
    const matchedEmail = user.emailAddresses.find(e =>
      e.emailAddress.trim().toLowerCase() === configuration.email);
    if (!matchedEmail || matchedEmail.verification?.status !== "verified" ||
      user.emailAddresses.some(e => isAdminEmail(e.emailAddress)) ||
      user.banned || user.locked || user.twoFactorEnabled) {
      throw new ReviewerAccessError(503, UNAVAILABLE);
    }
    const { rows: [profile] } = await pool.query<{
      id: string; email: string; group_confirmed: boolean;
    }>(
      "SELECT id,email,group_confirmed FROM collector_profiles WHERE id=$1",
      [user.id],
    );
    if (!profile || profile.email.trim().toLowerCase() !== configuration.email ||
      isAdminEmail(profile.email) || !profile.group_confirmed ||
      !(await hasAcceptedCurrentTerms(user.id))) {
      throw new ReviewerAccessError(503, UNAVAILABLE);
    }
    const ticket = await clerkClient.signInTokens.createSignInToken({
      userId: user.id, expiresInSeconds: REVIEW_TICKET_SECONDS,
    });
    if (!ticket.token || ticket.userId !== user.id) {
      throw new ReviewerAccessError(503, UNAVAILABLE);
    }
    return { ticket: ticket.token, reviewerUserId: user.id, expiresInSeconds: REVIEW_TICKET_SECONDS };
  } finally { activeVerifications -= 1; }
}
