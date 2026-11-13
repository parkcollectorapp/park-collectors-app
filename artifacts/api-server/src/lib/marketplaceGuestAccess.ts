import { createHash, randomBytes } from "node:crypto";
import type { Request, Response } from "express";
import { pool, type PoolClient } from "@workspace/db";

const ACCESS_COOKIE = "park_guest_order";
const ACCESS_LIFETIME_MS = 180 * 24 * 60 * 60 * 1000;
type Sql = Pick<PoolClient, "query">;

export const guestBuyerScope = (email: string) =>
  `guest:${createHash("sha256").update(email.trim().toLowerCase()).digest("hex")}`;

const tokenHash = (token: string) => createHash("sha256").update(token).digest("hex");

export async function issueGuestOrderToken(sql: Sql, orderId: string) {
  const token = randomBytes(32).toString("base64url");
  await sql.query(
    "INSERT INTO marketplace_guest_access(token_hash,order_id,expires_at) VALUES($1,$2,$3)",
    [tokenHash(token), orderId, new Date(Date.now() + ACCESS_LIFETIME_MS)],
  );
  return token;
}

function readCookie(req: Request) {
  const raw = req.headers.cookie?.split(";").map(part => part.trim()).find(part => part.startsWith(`${ACCESS_COOKIE}=`));
  if (!raw) return null;
  try { return decodeURIComponent(raw.slice(ACCESS_COOKIE.length + 1)); }
  catch { return null; }
}

export async function guestOrderForRequest(req: Request) {
  const token = readCookie(req);
  if (!token || token.length > 256) return null;
  const { rows: [access] } = await pool.query<{ order_id: string }>(
    `SELECT a.order_id FROM marketplace_guest_access a
     JOIN marketplace_orders o ON o.id=a.order_id
     WHERE a.token_hash=$1 AND a.expires_at>now() AND o.buyer_id IS NULL`,
    [tokenHash(token)],
  );
  return access?.order_id ?? null;
}

export async function guestTokenMatchesOrder(orderId: string, token: string) {
  if (token.length < 32 || token.length > 256) return false;
  const { rows: [access] } = await pool.query(
    `SELECT 1 FROM marketplace_guest_access a
     JOIN marketplace_orders o ON o.id=a.order_id
     WHERE a.order_id=$1 AND a.token_hash=$2 AND a.expires_at>now() AND o.buyer_id IS NULL`,
    [orderId, tokenHash(token)],
  );
  return Boolean(access);
}

export function setGuestOrderCookie(res: Response, token: string) {
  const maxAge = Math.floor(ACCESS_LIFETIME_MS / 1000);
  res.setHeader("Set-Cookie", `${ACCESS_COOKIE}=${encodeURIComponent(token)}; Path=/api/marketplace; HttpOnly; Secure; SameSite=Strict; Max-Age=${maxAge}`);
}

export async function claimGuestOrders(memberId: string, verifiedEmail: string) {
  const sql = await pool.connect();
  try {
    await sql.query("BEGIN");
    const { rows } = await sql.query<{ id: string }>(
      `UPDATE marketplace_orders SET buyer_id=$1
       WHERE buyer_id IS NULL AND lower(buyer_email)=lower($2)
       RETURNING id`,
      [memberId, verifiedEmail.trim()],
    );
    if (rows.length) {
      const ids = rows.map(row => row.id);
      await sql.query("DELETE FROM marketplace_guest_access WHERE order_id=ANY($1::text[])", [ids]);
      await sql.query(`
        WITH acquired AS (
          SELECT COALESCE(m.canonical_id,b.id) AS bucket_id
          FROM marketplace_orders o
          JOIN buckets b ON b.id=o.bucket_id
          LEFT JOIN catalog_design_members m ON m.release_id=b.id
          WHERE o.id=ANY($1::text[]) AND o.state='delivered' AND jsonb_array_length(o.bundle_items)=0
          UNION ALL
          SELECT COALESCE(m.canonical_id,b.id) AS bucket_id
          FROM marketplace_orders o
          CROSS JOIN LATERAL jsonb_array_elements(o.bundle_items) item
          JOIN buckets b ON b.id=item->>'bucketId'
          LEFT JOIN catalog_design_members m ON m.release_id=b.id
          WHERE o.id=ANY($1::text[]) AND o.state='delivered'
        )
        INSERT INTO bucket_states(member_id,bucket_id,owned)
        SELECT DISTINCT $2,bucket_id,true FROM acquired
        ON CONFLICT(member_id,bucket_id) DO UPDATE SET owned=true,updated_at=now()`,
      [ids, memberId]);
    }
    await sql.query("COMMIT");
    return rows.length;
  } catch (error) {
    await sql.query("ROLLBACK");
    throw error;
  } finally { sql.release(); }
}
