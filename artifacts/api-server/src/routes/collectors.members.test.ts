import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer } from "node:http";
import { after, mock, test } from "node:test";
import express, { type Request } from "express";
import { eq, sql } from "drizzle-orm";
import { db, pool, bucketsTable, bucketStatesTable, collectorProfilesTable, listingsTable } from "@workspace/db";
import * as designStore from "../lib/catalogDesignStore";
import { GetCollectorRankingsResponse } from "@workspace/api-zod";

// Keep the route, serializers, design resolver, and PostgreSQL queries real.
// Disable only unrelated startup writes/workers, as in the history API harness.
mock.module(new URL("../lib/catalogDesignStore.ts", import.meta.url).href, {
  namedExports: { ...designStore, seedPreviouslyConfirmedDesign: async () => {} },
});
mock.module(new URL("../lib/releaseAlerts.ts", import.meta.url).href, {
  namedExports: {
    startReleaseAlertWorker: () => {},
    wakeReleaseAlertWorker: () => {},
  },
});

after(async () => {
  mock.restoreAll();
  await pool.end();
});

const profiles = [false, true].flatMap((shareCollection) =>
  [false, true].flatMap((showContact) => [false, true].map((wishlistPrivate) => ({
    id: `privacy-fixture-${shareCollection}-${showContact}-${wishlistPrivate}`,
    name: `Fixture collector ${shareCollection} ${showContact} ${wishlistPrivate}`,
    email: `fixture-${shareCollection}-${showContact}-${wishlistPrivate}@example.invalid`,
    phone: `fixture-phone-${shareCollection}-${showContact}-${wishlistPrivate}`,
    shareCollection,
    wishlistPrivate,
    showContact,
    releaseEmails: true,
    groupConfirmed: true,
    joinedAt: new Date("2026-01-01T12:00:00.000Z"),
  }))),
);
const viewerId = profiles[0].id;

mock.module("@clerk/express", {
  namedExports: {
    getAuth: (req: Request) => ({ userId: req.get("x-test-user") ?? null }),
    clerkClient: {
      users: {
        getUser: async () => ({
          primaryEmailAddress: { emailAddress: "fixture@example.invalid" },
        }),
      },
    },
  },
});

function publicMember(profile: typeof profiles[number], showContact = profile.showContact) {
  // Explicit allowlist, not derived from the API schema: added fields must fail.
  return {
    id: profile.id,
    name: profile.name,
    ownedCount: 1,
    wishlistCount: profile.wishlistPrivate ? null : 1,
    shareCollection: profile.shareCollection,
    wishlistPrivate: profile.wishlistPrivate,
    listingCount: 1,
    email: showContact ? profile.email : null,
    phone: showContact ? profile.phone : null,
  };
}

test("member directory shows all collectors while respecting collection and contact privacy", async (t) => {
  const rollback = new Error("rollback isolated member API fixtures");
  await assert.rejects(db.transaction(async (tx) => {
    // Shadow every table read by these endpoints. No real profiles/catalog
    // records are read or changed, and explicit IDs avoid real serial sequences.
    // No defaults/indexes/FKs are copied from the permanent tables.
    const tables = [
      "collector_profiles", "bucket_states", "listings", "buckets", "catalog_design_members",
      "bucket_ratings", "bucket_market_values",
    ];
    for (const table of tables) {
      await tx.execute(sql.raw(
        `CREATE TEMP TABLE ${table} (LIKE public.${table} INCLUDING CONSTRAINTS) ON COMMIT DROP`,
      ));
    }
    await tx.execute(sql`SET LOCAL search_path TO pg_temp`);
    await tx.execute(sql`ALTER TABLE pg_temp.collector_profiles ALTER COLUMN founding_member SET DEFAULT false`);
    await tx.execute(sql`ALTER TABLE pg_temp.collector_profiles ALTER COLUMN email_messages SET DEFAULT true`);
    for (const table of tables) {
      const [location] = (await tx.execute(sql`
        SELECT to_regclass(${table})::oid =
               to_regclass(${`pg_temp.${table}`})::oid AS isolated
      `)).rows;
      assert.equal(location.isolated, true, `${table} must resolve to a temporary table`);
    }

    await tx.insert(collectorProfilesTable).values(profiles);
    const bucketId = "privacy-fixture-bucket";
    await tx.insert(bucketsTable).values({
      id: bucketId, name: "Test fixture, not catalog data", year: 2026,
      destination: "Fixture destination", park: "Fixture park",
      datePrecision: "day", notes: "", characters: [], seasons: [], festivals: [], owned: false, releaseHistory: [],
    });
    await tx.insert(bucketStatesTable).values(profiles.map((profile) => ({
      memberId: profile.id, bucketId, owned: true, wishlisted: true,
      updatedAt: new Date("2026-01-01T12:00:00.000Z"),
    })));
    await tx.insert(listingsTable).values(profiles.map((profile, index) => ({
      id: index + 1, memberId: profile.id, bucketId, type: "sale",
      price: "12.00", condition: "Fixture condition", notes: "Fixture listing",
      shippingPrice: "0", status: "listed", photoSource: "catalog", photoIds: [],
      createdAt: new Date("2026-01-01T12:00:00.000Z"),
    })));

    const select = mock.method(db, "select", tx.select.bind(tx));
    let server: ReturnType<typeof createServer> | undefined;
    try {
      const { default: collectors } = await import("./collectors");
      const app = express();
      app.use("/api", collectors);
      server = createServer(app);
      server.listen(0, "127.0.0.1");
      await once(server, "listening");
      const address = server.address();
      assert.ok(address && typeof address === "object");
      // Ephemeral fixture server only, not the running application service.
      const endpoint = `http://127.0.0.1:${address.port}/api/collectors/members`;
      const request = (id?: string) =>
        fetch(id === undefined ? endpoint : `${endpoint}/${encodeURIComponent(id)}`, {
          headers: { "x-test-user": viewerId },
        });
      const directory = async () => {
        const response = await request();
        assert.equal(response.status, 200);
        return await response.json() as unknown[];
      };
      const detail = async (id: string) => {
        const response = await request(id);
        assert.equal(response.status, 200);
        return await response.json() as {
          member: ReturnType<typeof publicMember>;
          shelf: { owned: { id: string }[]; wishlist: { id: string }[]; listings: { memberId: string }[] };
        };
      };
      const shared = profiles.filter(profile => profile.shareCollection);
      const rankingsUrl = endpoint.replace(/members$/, "rankings");

      await t.test("signed-out visitors cannot read member names or collection totals", async () => {
        for (const url of [endpoint, rankingsUrl, `${endpoint}/${encodeURIComponent(viewerId)}`]) {
          const response = await fetch(url);
          assert.equal(response.status, 401);
          assert.deepEqual(await response.json(), { error: "Sign in is required." });
        }
      });

      await t.test("authenticated directory lists all profiles with owned totals and hides private wishlist totals", async () => {
        const rows = await directory() as ReturnType<typeof publicMember>[];
        assert.deepEqual(rows, [...profiles]
          .sort((a, b) => a.name.localeCompare(b.name))
          .map(profile => publicMember(profile)));
        assert.ok(rows.every(row => row.ownedCount === 1));
        assert.ok(rows.filter(row => row.wishlistPrivate).every(row => row.wishlistCount === null));
      });

      await t.test("private collections stay hidden; wishlist visibility is independent", async () => {
        for (const profile of profiles.filter(profile => !profile.shareCollection && profile.id !== viewerId)) {
          const result = await detail(profile.id);
          assert.deepEqual(result.member, publicMember(profile));
          assert.deepEqual(result.shelf.owned, []);
          assert.deepEqual(result.shelf.wishlist.map(bucket => bucket.id), profile.wishlistPrivate ? [] : [bucketId]);
          assert.deepEqual(result.shelf.listings.map(listing => listing.memberId), [profile.id]);
          if (!profile.showContact) {
            const body = JSON.stringify(result);
            assert.equal(body.includes(profile.email), false);
            assert.equal(body.includes(profile.phone), false);
          }
        }
        const missing = await request("privacy-fixture-missing");
        assert.equal(missing.status, 404);
        assert.deepEqual(await missing.json(), { error: "Member not found." });
      });

      await t.test("private owner sees own shelf; rankings exclude other private identities/counts and all contact fields", async () => {
        const own = await detail(viewerId);
        assert.deepEqual(own.shelf.owned.map(bucket => bucket.id), [bucketId]);
        assert.deepEqual(own.shelf.wishlist.map(bucket => bucket.id), [bucketId]);
        const response = await fetch(rankingsUrl, { headers: { "x-test-user": viewerId } });
        assert.equal(response.status, 200);
        assert.equal(response.headers.get("cache-control"), "private, no-store");
        const result = GetCollectorRankingsResponse.parse(await response.json());
        assert.equal(result.catalogTotal, 1);
        assert.deepEqual(result.entries.map((entry: { id: string }) => entry.id).sort(), shared.map(p => p.id).sort());
        assert.equal(result.yourRank.id, viewerId);
        assert.equal(result.yourRank.ownedCount, 1);
        assert.equal(result.yourRank.percentage, 100);
        const allowed = ["id", "name", "rank", "ownedCount", "percentage", "shareCollection"].sort();
        for (const entry of [...result.entries, result.yourRank]) {
          assert.deepEqual(Object.keys(entry).sort(), allowed);
          assert.equal(entry.rank, 1);
        }
        const hidden = profiles.find(p => !p.shareCollection && p.id !== viewerId)!;
        assert.equal(JSON.stringify(result).includes(hidden.id), false);
        assert.equal(JSON.stringify(result).includes(hidden.name), false);
      });

      await t.test("shared detail exposes exactly the intended member fields and that collector's shelf", async () => {
        for (const profile of shared) {
          const result = await detail(profile.id);
          assert.deepEqual(Object.keys(result).sort(), ["member", "shelf"]);
          assert.deepEqual(result.member, publicMember(profile));
          assert.deepEqual(Object.keys(result.shelf).sort(), ["listings", "owned", "wishlist"]);
          assert.deepEqual(result.shelf.owned.map(bucket => bucket.id), [bucketId]);
          assert.deepEqual(result.shelf.wishlist.map(bucket => bucket.id), profile.wishlistPrivate ? [] : [bucketId]);
          assert.deepEqual(result.shelf.listings.map(listing => listing.memberId), [profile.id]);
          if (!profile.showContact) {
            const body = JSON.stringify(result);
            assert.equal(body.includes(profile.email), false);
            assert.equal(body.includes(profile.phone), false);
          }
        }
      });

      await t.test("contact opt-in and revocation take effect in both endpoints", async () => {
        const profile = shared.find(profile => !profile.showContact)!;
        for (const showContact of [true, false]) {
          await tx.update(collectorProfilesTable).set({ showContact })
            .where(eq(collectorProfilesTable.id, profile.id));
          const rows = await directory() as ReturnType<typeof publicMember>[];
          assert.deepEqual(rows.find(row => row.id === profile.id), publicMember(profile, showContact));
          assert.deepEqual((await detail(profile.id)).member, publicMember(profile, showContact));
        }
      });

      await t.test("revoking collection sharing keeps the member total visible but hides item lists", async () => {
        const profile = shared.find(profile => profile.showContact)!;
        await tx.update(collectorProfilesTable).set({ shareCollection: false })
          .where(eq(collectorProfilesTable.id, profile.id));
        const rows = await directory() as ReturnType<typeof publicMember>[];
        const updatedProfile = { ...profile, shareCollection: false };
        assert.deepEqual(rows.find(row => row.id === profile.id), publicMember(updatedProfile));
        const result = await detail(profile.id);
        assert.deepEqual(result.member, publicMember(updatedProfile));
        assert.deepEqual(result.shelf.owned, []);
        assert.deepEqual(result.shelf.wishlist.map(bucket => bucket.id), profile.wishlistPrivate ? [] : [bucketId]);
        const rankings = GetCollectorRankingsResponse.parse(await fetch(rankingsUrl, { headers: { "x-test-user": viewerId } }).then(res => res.json()));
        assert.equal(rankings.entries.some((entry: { id: string }) => entry.id === profile.id), false);
      });
      await t.test("wishlist privacy and revocation hide items/counts without changing collection/contact sharing", async () => {
        const profile = profiles.find(p => p.shareCollection && p.id !== viewerId && !p.wishlistPrivate)!;
        for (const wishlistPrivate of [true, false]) {
          await tx.update(collectorProfilesTable).set({ wishlistPrivate }).where(eq(collectorProfilesTable.id, profile.id));
          const updated = { ...profile, wishlistPrivate };
          assert.deepEqual((await detail(profile.id)).member, publicMember(updated));
          const result = await detail(profile.id);
          assert.deepEqual(result.shelf.wishlist.map(b => b.id), wishlistPrivate ? [] : [bucketId]);
          assert.deepEqual(result.shelf.owned.map(b => b.id), [bucketId]);
          assert.deepEqual((await directory() as ReturnType<typeof publicMember>[]).find(m => m.id === profile.id), publicMember(updated));
        }
      });
    } finally {
      if (server) {
        await new Promise<void>((resolve, reject) => {
          server!.close(error => error ? reject(error) : resolve());
          server!.closeAllConnections();
        });
      }
      select.mock.restore();
    }
    throw rollback;
  }), error => error === rollback);
});
