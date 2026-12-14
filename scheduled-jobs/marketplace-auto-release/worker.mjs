import { pathToFileURL } from "node:url";

export async function run({ env = process.env, fetchImpl = fetch, log = console.log, check = false } = {}) {
  const token = env.RELEASE_RESEARCH_TOKEN;
  if (!token || token.length < 32) {
    throw new Error("Set RELEASE_RESEARCH_TOKEN in the scheduled project's Secrets.");
  }
  let base;
  try {
    base = new URL(env.PARK_COLLECTORS_APP_URL);
  } catch {
    throw new Error("Set PARK_COLLECTORS_APP_URL to the published app URL.");
  }
  if (base.protocol !== "https:" || base.username || base.password || base.search || base.hash || base.pathname !== "/") {
    throw new Error("PARK_COLLECTORS_APP_URL must be the HTTPS origin of the published app.");
  }

  const url = `${base.origin}/api/internal/marketplace-auto-release/${check ? "status" : "run"}`;
  let response;
  try {
    response = await fetchImpl(url, {
      method: check ? "GET" : "POST",
      headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
      redirect: "error",
      signal: AbortSignal.timeout(60_000),
    });
  } catch {
    throw new Error("The published app could not be reached. Check the app and scheduler logs.");
  }
  if (!response.ok) {
    throw new Error(`Published marketplace payout endpoint returned HTTP ${response.status}. Check app publishing and scheduler authorization.`);
  }
  let data;
  try {
    data = await response.json();
  } catch {
    throw new Error("The published endpoint did not return JSON. Publish the updated app API first.");
  }
  if (check) {
    if (data.ready !== true) throw new Error("The marketplace payout endpoint is not ready.");
    log("Marketplace payout scheduler authorization is ready. This check did not release funds.");
    return data;
  }
  if (![data.eligible, data.released, data.feedbackAdded, data.failed].every(Number.isInteger) ||
      data.eligible < 0 || data.released < 0 || data.feedbackAdded < 0 || data.failed < 0) {
    throw new Error("The payout endpoint returned an invalid result. Check the published app logs.");
  }
  log(`Auto-release run: ${data.released} payouts, ${data.feedbackAdded} automatic 5-star ratings, ${data.failed} failures queued for retry.`);
  return data;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  run({ check: process.argv.includes("--check") }).catch(error => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
