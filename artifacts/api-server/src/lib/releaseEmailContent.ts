import { FIGMENT_HOLIDAY_PREORDER, isFutureReleaseDate } from "@workspace/api-zod/marketplace-policy";

export interface ReleaseEmailBucket {
  id: string;
  name: string;
  releaseDate: string | null;
  destination: string;
  park: string;
  imageUrl: string | null;
}

function escapeHtml(value: string): string {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&#39;");
}

export function appBaseUrl(): URL {
  const configured = process.env.POPCORN_APP_URL?.trim();
  if (!configured) throw new Error("POPCORN_APP_URL must be set to the published app URL before sending alerts.");
  const url = new URL(configured);
  if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash) {
    throw new Error("POPCORN_APP_URL must be a public HTTPS URL without credentials, query, or fragment.");
  }
  if (url.hostname.endsWith(".replit.dev") || url.hostname === "localhost") {
    throw new Error("Release alerts must link to the published app, not the development preview.");
  }
  url.pathname = `${url.pathname.replace(/\/$/, "")}/`;
  return url;
}

export function appBucketUrl(bucketId: string): string {
  return new URL(`bucket/${encodeURIComponent(bucketId)}`, appBaseUrl()).toString();
}

export function buildReleaseEmail(bucket: ReleaseEmailBucket, test = false, now = new Date()) {
  const link = appBucketUrl(bucket.id);
  const account = new URL("account", appBaseUrl()).toString();
  const replyTo = process.env.POPCORN_RELEASES_REPLY_TO?.trim();
  let photo = "";
  if (bucket.imageUrl) {
    const url = new URL(bucket.imageUrl, appBaseUrl());
    if (url.protocol === "https:") {
      photo = `<img src="${escapeHtml(url.toString())}" alt="${escapeHtml(bucket.name)}" style="display:block;max-width:100%;max-height:320px;margin:20px auto;border-radius:12px" />`;
    }
  }
  const testNotice = test ? '<p style="padding:12px;background:#342651;color:#f4db91">TEST EMAIL ONLY — this uses an existing catalog entry to check email delivery. It is not a new-release announcement.</p>' : "";
  const purchaseText=bucket.id===FIGMENT_HOLIDAY_PREORDER.itemId
    ? `${isFutureReleaseDate(bucket.releaseDate,now) ? 'Preorder' : 'Buy now'} for $65 plus shipping calculated before payment. Existing processing fees are deducted from seller proceeds, not added again to the buyer total. This is a prepaid sourcing request, not a guarantee of availability. If a shopper cannot be found, the owner can cancel and issue a full refund. There is no automatic cancellation deadline.`
    : '';
  const purchaseHtml=purchaseText?`<p style="line-height:1.6;color:#e2dced">${escapeHtml(purchaseText)}</p>`:'';
  return {
    ...(replyTo ? { reply_to: replyTo } : {}),
    subject: `${test ? "[TEST] " : ""}New bucket release: ${bucket.name}`,
    html: `<!doctype html><html><body style="margin:0;background:#111027;color:#f8f5ff;font-family:Arial,sans-serif;padding:28px"><main style="max-width:600px;margin:0 auto;border:1px solid #b99b50;border-radius:18px;background:#191832;padding:28px">${testNotice}<p style="margin:0;color:#e6ca79;letter-spacing:.12em;text-transform:uppercase;font-size:12px">New popcorn bucket release</p><h1 style="font-family:Georgia,serif;font-size:32px;color:#f2dfa3;font-weight:normal">${escapeHtml(bucket.name)}</h1>${photo}<p style="line-height:1.6;color:#e2dced"><strong>Destination:</strong> ${escapeHtml(bucket.destination)}<br /><strong>Park:</strong> ${escapeHtml(bucket.park)}<br /><strong>Release date:</strong> ${escapeHtml(bucket.releaseDate ?? "Date not listed")}</p>${purchaseHtml}<p><a href="${escapeHtml(link)}" style="display:inline-block;background:#d7b85f;color:#201b31;padding:13px 20px;border-radius:999px;text-decoration:none;font-weight:bold">View this bucket</a></p><p style="margin-top:26px;color:#b8b2c5;font-size:12px">You receive release alerts at your sign-up email when they are enabled in your collector account. <a href="${escapeHtml(account)}" style="color:#e6ca79">Manage email preferences or opt out</a>.</p></main></body></html>`,
    text: [
      ...(test ? ["TEST EMAIL ONLY — existing catalog entry, not a new announcement."] : []),
      `New popcorn bucket release: ${bucket.name}`,
      `Destination: ${bucket.destination}`, `Park: ${bucket.park}`,
      `Release date: ${bucket.releaseDate ?? "Date not listed"}`,
       ...(purchaseText ? [purchaseText] : []),
      `View it: ${link}`, `Manage email preferences or opt out: ${account}`,
    ].join("\n"),
  };
}
