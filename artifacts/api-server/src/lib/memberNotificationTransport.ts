import { createHash } from "node:crypto";
import { proxyResend } from "./resendTransport";
import webPush from "web-push";
import { appEmailSender } from "./emailSender";
import { buildCatalogReleaseEmail } from "./releaseEmailContent";
import type { PoolClient } from "@workspace/db";

export type NotificationSql = Pick<PoolClient, "query">;

export function pushEndpointId(endpoint: string) {
  return createHash("sha256").update(endpoint).digest("hex");
}

export function validPushSubscription(value: { endpoint: string; keys: { p256dh: string; auth: string } }) {
  try {
    const url = new URL(value.endpoint);
    const host = url.hostname.toLowerCase();
    const trusted = host === "fcm.googleapis.com" || host === "updates.push.services.mozilla.com" ||
      host.endsWith(".push.services.mozilla.com") || host.endsWith(".push.apple.com") ||
      host.endsWith(".notify.windows.com");
    const key = Buffer.from(value.keys.p256dh, "base64url");
    return trusted && url.protocol === "https:" && !url.port && !url.username && !url.password &&
      key.length === 65 && key[0] === 4 && Buffer.from(value.keys.auth, "base64url").length === 16;
  } catch { return false; }
}

// The application generates and retains its own signing key in server-only storage.
// Never include the private key in API responses, logs, diagnostics, or fixtures.
export async function notificationKeys(sql: NotificationSql) {
  const { rows: [existing] } = await sql.query("SELECT public_key,private_key FROM member_push_keys WHERE id='main'");
  if (existing) return existing as { public_key: string; private_key: string };
  const keys = webPush.generateVAPIDKeys();
  await sql.query(`INSERT INTO member_push_keys(id,public_key,private_key) VALUES('main',$1,$2)
    ON CONFLICT(id) DO NOTHING`, [keys.publicKey, keys.privateKey]);
  const { rows: [saved] } = await sql.query("SELECT public_key,private_key FROM member_push_keys WHERE id='main'");
  return saved as { public_key: string; private_key: string };
}

export async function sendMemberPush(sql: NotificationSql, device: any, payload: object) {
  const keys = await notificationKeys(sql);
  await webPush.sendNotification({ endpoint: device.endpoint, keys: { p256dh: device.p256dh, auth: device.auth } },
    JSON.stringify(payload), {
      TTL: 3600, timeout: 10000,
      vapidDetails: { subject: "https://buckets.herewegovacations.com", publicKey: keys.public_key, privateKey: keys.private_key },
    });
}

export async function sendMessageEmail(email: string, threadId: string, key: string) {
  const from = appEmailSender();
  if (!from) throw new Error("Member email sender is not configured.");
  // Same public app destination as the existing marketplace transactional emails.
  const link = `https://buckets.herewegovacations.com/messages/${encodeURIComponent(threadId)}`;
  const response = await proxyResend("/emails", {
    method: "POST", headers: { "Idempotency-Key": key },
    body: { from, to: email, subject: "You have a new message — The Park Collectors App",
      text: `You have new private messages in The Park Collectors App. Sign in to read and reply: ${link}\n\nManage message emails in Account settings.`,
      html: `<p>You have new private messages in The Park Collectors App.</p><p><a href="${link}">Sign in to read and reply</a></p><p>Manage message emails in Account settings.</p>` },
  });
  if (!response.ok) throw new Error(`Message email rejected (HTTP ${response.status}).`);
  const data = await response.json() as { id?: string };
  if (!data.id) throw new Error("Email provider did not confirm delivery acceptance.");
  return data.id;
}

export async function sendOfferEmail(email: string, key: string) {
  const from = appEmailSender();
  if (!from) throw new Error("Member email sender is not configured.");
  const response = await proxyResend("/emails", {
    method:"POST", headers:{"Idempotency-Key":key},
    body:{from,to:email,subject:"Marketplace offer update — The Park Collectors App",
      text:"You have a new marketplace offer or response. Sign in to review the amount and accept, decline, counteroffer, or complete checkout: https://buckets.herewegovacations.com/offers\n\nShipping is calculated separately. Accepting an offer does not confirm payment.",
      html:'<p>You have a new marketplace offer or response.</p><p><a href="https://buckets.herewegovacations.com/offers">Review your offers</a> to accept, decline, counteroffer, or complete checkout.</p><p>Shipping is calculated separately. Accepting an offer does not confirm payment.</p>'},
  });
  if (!response.ok) throw new Error(`Offer email rejected (HTTP ${response.status}).`);
  const data = await response.json() as {id?:string};
  if (!data.id) throw new Error("Email provider did not confirm acceptance.");
  return data.id;
}

export async function sendReleaseRequestEmail(email:string,key:string,opportunity:boolean) {
  const from=appEmailSender();
  if(!from) throw new Error('Member email sender is not configured.');
  const link='https://buckets.herewegovacations.com/release-requests';
  const text=opportunity
    ? 'A buyer has paid for a new-release sourcing request. The first eligible shopper to accept gets the order. Review the item, included shipping, seller proceeds and ship-by target before accepting. If the item has not been released yet, the 5-day target starts after release or acceptance, whichever is later; otherwise it starts after acceptance.'
    : 'Your prepaid release request has an update. Sign in to view its acceptance or refund status.';
  const response=await proxyResend('/emails',{
    method:'POST',headers:{'Idempotency-Key':key},
    body:{from,to:email,subject:opportunity?'Paid release request available — The Park Collectors App':'Release request update — The Park Collectors App',
      text:`${text}\n\n${link}`,html:`<p>${text}</p><p><a href="${link}">View release requests</a></p>`},
  });
  if(!response.ok) throw new Error(`Release request email rejected (HTTP ${response.status}).`);
  const data=await response.json() as {id?:string};
  if(!data.id) throw new Error('Email provider did not confirm acceptance.');
  return data.id;
}

export async function sendWishlistEmail(email: string, listingId: string, key: string) {
  const from=appEmailSender();
  if(!from) throw new Error("Member email sender is not configured.");
  const link=`https://buckets.herewegovacations.com/listings/${encodeURIComponent(listingId)}`;
  const response=await proxyResend("/emails",{
    method:"POST",headers:{"Idempotency-Key":key},
    body:{from,to:email,subject:"An item on your wishlist is for sale! — The Park Collectors App",
      text:`A matching item from your wishlist is now available in the Marketplace. View the listing: ${link}\n\nAvailability can change. Opening this alert does not reserve the item. Remove an item from your wishlist to stop future match alerts for it.`,
      html:`<p>A matching item from your wishlist is now available in the Marketplace.</p><p><a href="${link}">View the listing</a></p><p>Availability can change. Opening this alert does not reserve the item.</p><p>Remove an item from your wishlist to stop future match alerts for it.</p>`},
  });
  if(!response.ok) throw new Error(`Wishlist email rejected (HTTP ${response.status}).`);
  const data=await response.json() as {id?:string};
  if(!data.id) throw new Error("Email provider did not confirm acceptance.");
  return data.id;
}

export async function sendCatalogReleaseEmail(email: string, release: {
  name: string;
  category: string;
  location: string;
  releaseDate: string | null;
  path: string;
  announcement?: {
    sourceName: string;
    articleUrl: string | null;
    retailPriceCents: number | null;
    listingPriceCents: number | null;
    listingId: number | null;
  };
  sample?: boolean;
}, key: string) {
  const from = appEmailSender();
  if (!from) throw new Error("Member email sender is not configured.");
  const response = await proxyResend("/emails", {
    method: "POST",
    headers: { "Idempotency-Key": key },
    body: { from, to: email, ...buildCatalogReleaseEmail(release) },
  });
  if (!response.ok) throw new Error(`Release email rejected (HTTP ${response.status}).`);
  const data = await response.json() as { id?: string };
  if (!data.id) throw new Error("Email provider did not confirm acceptance.");
  return data.id;
}
