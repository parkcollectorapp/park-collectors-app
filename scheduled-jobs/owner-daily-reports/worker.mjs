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

  const url = `${base.origin}/api/internal/owner-daily-reports/${check ? "status" : "run"}`;
  for (let attempt = 0; attempt < 3; attempt++) {
    let response;
    try {
      response = await fetchImpl(url, {
        method: check ? "GET" : "POST",
        headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
        redirect: "error",
        signal: AbortSignal.timeout(60_000),
      });
    } catch {
      if (attempt < 2) continue;
      throw new Error("The published app could not be reached after three attempts. Check the app and scheduler logs.");
    }
    if (!response.ok) {
      if (([409, 429].includes(response.status) || response.status >= 500) && attempt < 2) continue;
      throw new Error(`Published daily reports endpoint returned HTTP ${response.status}. Check app publishing and scheduler authorization.`);
    }
    let data;
    try {
      data = await response.json();
    } catch {
      throw new Error("The published endpoint did not return JSON. Publish the new app route first.");
    }
    if (check) {
      if (data.ready !== true) throw new Error("The daily reports endpoint is not ready.");
      log("Scheduler authorization is ready. This check did not send reports.");
      return data;
    }
    if (typeof data.day !== "string" || data.timezone !== "America/New_York" ||
        !["sent", "already_sent"].includes(data.reports?.signups) ||
        !["sent", "already_sent"].includes(data.reports?.sales)) {
      if (attempt < 2) continue;
      throw new Error("The daily reports did not finish. Review the app and scheduler logs.");
    }
    log(`Owner daily reports completed for ${data.day} (${data.timezone}).`);
    return data;
  }
  throw new Error("The daily report request did not complete.");
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  run({ check: process.argv.includes("--check") }).catch(error => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
