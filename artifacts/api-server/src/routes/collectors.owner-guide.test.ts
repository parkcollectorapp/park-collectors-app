import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer } from "node:http";
import { randomUUID } from "node:crypto";
import { after, mock, test } from "node:test";
import express from "express";
import { eq } from "drizzle-orm";
import { db, pool, collectorProfilesTable } from "@workspace/db";
import { GetBucketResponse, GetBucketsResponse } from "@workspace/api-zod";
import * as designStore from "../lib/catalogDesignStore";
import guide from "../data/ownerCollectorGuide.json";
import originalPrices from "../data/originalPrices.json";
import rareFacts from "../data/rareFacts.json";

const id = `owner-guide-test-${randomUUID()}`;
mock.module("@clerk/express", {
  namedExports: {
    getAuth: () => ({ userId: id }),
    clerkClient: { users: { getUser: async () => ({ primaryEmailAddress: { emailAddress: "fixture@example.invalid" } }) } },
  },
});
mock.module(new URL("../lib/catalogDesignStore.ts", import.meta.url).href, {
  namedExports: { ...designStore, seedPreviouslyConfirmedDesign: async () => {} },
});
mock.module(new URL("../lib/releaseAlerts.ts", import.meta.url).href, {
  namedExports: { startReleaseAlertWorker: () => {}, wakeReleaseAlertWorker: () => {} },
});
after(async () => {
  await db.delete(collectorProfilesTable).where(eq(collectorProfilesTable.id, id));
  mock.restoreAll();
  await pool.end();
});

test("real detail/catalog response schemas preserve grouped owner scores and condition values", async () => {
  await db.insert(collectorProfilesTable).values({
    id, name: "Temporary guide verification", email: `${id}@example.invalid`,
    phone: "5550100", groupConfirmed: true, releaseEmails: false,
  });
  const { default: router } = await import("./collectors");
  const app = express();
  app.use("/api", router);
  const server = createServer(app).listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const base = `http://127.0.0.1:${address.port}/api`;
  try {
    for (const bucketId of Object.keys(guide.ratings) as (keyof typeof guide.ratings)[]) {
      const response = await fetch(`${base}/collectors/buckets/${bucketId}`);
      assert.equal(response.status, 200, `${bucketId}: ${await response.clone().text()}`);
      const body = GetBucketResponse.parse(await response.json());
      assert.equal(body.rareFact, rareFacts[bucketId as keyof typeof rareFacts] ?? null, `${bucketId}: rare fact`);
      assert.equal(body.originalPrice, originalPrices[bucketId as keyof typeof originalPrices] ?? null, `${bucketId}: original price`);
      assert.ok(body.aiRatings);
      for (const [key, value] of Object.entries(guide.ratings[bucketId]))
        assert.equal(body.aiRatings[key as keyof typeof body.aiRatings], value, `${bucketId}.${key}`);
      assert.equal(body.aiRatings.source, guide.provisionalOverallRatings.includes(bucketId)
        ? `${guide.source} — Overall rating provisional` : guide.source);
      if (!Object.hasOwn(guide.marketValues, bucketId)) {
        assert.equal(body.marketValue, null);
      } else {
        const value = guide.marketValues[bucketId as keyof typeof guide.marketValues];
        assert.ok(body.marketValue);
        assert.equal(body.marketValue.low, value.low);
        assert.equal(body.marketValue.high, value.high);
        assert.equal(body.marketValue.method, value.method);
        assert.equal(body.marketValue.sourceName, guide.source);
        assert.equal(body.marketValue.sourceUrl, "");
      }
    }
    const baymax = GetBucketResponse.parse(await (await fetch(`${base}/collectors/buckets/347`)).json());
    assert.equal(baymax.marketValue?.low, 40);
    assert.equal(baymax.marketValue?.high, 79);
    assert.equal(baymax.marketValue?.method, guide.marketValues["347"].method);
    assert.equal(baymax.marketValue?.asOf.toISOString().slice(0, 10), "2026-12-08");
    assert.ok(baymax.behindBucketStory?.includes("wasn't speed, power, or advanced weaponry"));
    for (const bucketId of ["336", "337"]) {
      const bdx = GetBucketResponse.parse(await (await fetch(`${base}/collectors/buckets/${bucketId}`)).json());
      assert.equal(bdx.marketValue?.low, 19);
      assert.equal(bdx.marketValue?.high, 55);
      assert.equal(bdx.marketValue?.method, guide.marketValues[bucketId as keyof typeof guide.marketValues].method);
      assert.equal(bdx.marketValue?.asOf.toISOString().slice(0, 10), "2026-12-08");
    }
    const pizzaPlanet = GetBucketResponse.parse(await (await fetch(`${base}/collectors/buckets/246`)).json());
    assert.equal(pizzaPlanet.id, "235");
    assert.equal(pizzaPlanet.originalPrice, originalPrices["246"]);
    assert.equal(pizzaPlanet.aiRatings?.overallRating, 4.8);
    assert.ok(pizzaPlanet.behindBucketStory?.includes("The supplied profile gives the Walt Disney World edition"));
    assert.deepEqual(pizzaPlanet.releases.map(release => release.id), ["235", "246"]);
    const response = await fetch(`${base}/collectors/buckets`);
    assert.equal(response.status, 200, await response.clone().text());
    const rows = GetBucketsResponse.parse(await response.json());
    assert.equal(rows.find(row => row.id === "1")?.originalPrice, null);
    assert.equal(rows.find(row => row.id === "1")?.rareFact, null);
    const bucket1 = GetBucketResponse.parse(await (await fetch(`${base}/collectors/buckets/1`)).json());
    assert.equal(bucket1.rareFact, null);
    const enchantedRose = GetBucketResponse.parse(await (await fetch(`${base}/collectors/buckets/131`)).json());
    assert.ok(enchantedRose.behindBucketStory?.includes("an enchanted rose that represented both the Beast's curse and his remaining hope"));
    assert.ok(enchantedRose.behindBucketStory?.includes("The Big Pop popcorn shop"));
    assert.ok(enchantedRose.behindBucketStory?.includes("reported return in 2026"));
    for (const id of ["96", "142", "336", "356", "366"] as const) {
      const response = await fetch(`${base}/collectors/buckets/${id}`);
      assert.equal(response.status, 200);
      const detail = GetBucketResponse.parse(await response.json());
      assert.equal(detail.rareFact, rareFacts[id], `${id}: supplied fact survives API`);
    }
    for (const [canonicalId, price] of [["199", originalPrices["199"]], ["286", originalPrices["286"]]]) {
      const detail = GetBucketResponse.parse(await (await fetch(`${base}/collectors/buckets/${canonicalId}`)).json());
      assert.equal(detail.originalPrice, price);
    }
    for (const [canonicalId, score] of [["199", 4.7], ["219", 4.5], ["190", 4.7]]) {
      const detail = GetBucketResponse.parse(await (await fetch(`${base}/collectors/buckets/${canonicalId}`)).json());
      assert.equal(detail.aiRatings?.overallRating, score);
    }
  } finally {
    await new Promise<void>(resolve => server.close(() => resolve()));
  }
});
