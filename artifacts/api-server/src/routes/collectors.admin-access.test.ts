import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer } from "node:http";
import { after, mock, test } from "node:test";
import express, { type Request } from "express";
import { eq, sql } from "drizzle-orm";
import {
  GetAdminStatsResponse, CombineCatalogDesignsResponse, ImportCatalogResponse,
} from "@workspace/api-zod";
import {
  db, pool, bucketsTable, bucketStatesTable, collectorProfilesTable,
  listingsTable, catalogDesignMembersTable, catalogDesignHistoryTable,
  releaseAlertDeliveriesTable,
} from "@workspace/db";
import * as designStore from "../lib/catalogDesignStore";

// The real routes, collectorAccess policy, schemas and design writes run here.
// Only identity-provider responses and unrelated startup work are stubbed.
const ownerId = "admin-access-owner";
const ownerEmail = "admin-owner@example.invalid";
const collectorId = "admin-access-collector";
let failDesignSeedForBucket: string | null = null;
const getUser = mock.fn(async (id: string) => ({
  primaryEmailAddress: id === "admin-access-no-email" ? null : {
    emailAddress: id === ownerId ? `  ${ownerEmail.toUpperCase()}  `
      : id === "approved-second-owner" ? "sammywhite83@gmail.com" : "collector@example.invalid",
  },
}));
const wakeAlertWorker = mock.fn(() => {});
mock.module("@clerk/express", {
  namedExports: {
    getAuth: (req: Request) => ({ userId: req.get("x-test-user") ?? null }),
    clerkClient: { users: { getUser } },
  },
});
mock.module(new URL("../lib/catalogDesignStore.ts", import.meta.url).href, {
  namedExports: {
    ...designStore,
    seedPreviouslyConfirmedDesign: async (tx?: Parameters<typeof designStore.seedPreviouslyConfirmedDesign>[0]) => {
      if (!tx) return;
      await designStore.seedPreviouslyConfirmedDesign(tx);
      if (failDesignSeedForBucket) {
        await tx.insert(catalogDesignMembersTable).values({
          releaseId: failDesignSeedForBucket,
          canonicalId: failDesignSeedForBucket,
          confirmedBy: ownerId,
        });
        throw new Error("Injected post-import design setup failure");
      }
    },
  },
});
mock.module(new URL("../lib/releaseAlerts.ts", import.meta.url).href, {
  namedExports: {
    startReleaseAlertWorker: () => {},
    wakeReleaseAlertWorker: wakeAlertWorker,
  },
});
after(async () => {
  mock.restoreAll();
  await pool.end();
});

const joinedAt = new Date("2026-01-01T12:00:00.000Z");
const profiles = [
  { id: ownerId, name: "Fixture owner", email: ownerEmail, phone: "fixture-owner-phone" },
  // A collector cannot gain access by having the owner's name in their profile.
  { id: collectorId, name: "Fixture owner", email: "collector@example.invalid", phone: "fixture-private-phone" },
].map(profile => ({
  ...profile, joinedAt, shareCollection: false, showContact: false,
  releaseEmails: false, groupConfirmed: true,
}));
const releases = ["a", "b", "c"].map((suffix, index) => ({
  id: `admin-access-release-${suffix}`, name: `Fixture release ${suffix}`,
  year: 2024 + index, releaseDate: null, datePrecision: "year",
  destination: "Fixture destination", park: "Fixture park", notes: "",
  verification: null, characters: [], seasons: [], festivals: [],
  owned: false, imageUrl: null, originalPrice: null, rareFact: null, behindBucketStory: null, releaseHistory: [],
}));
const combineBody = {
  releaseIds: releases.map(release => release.id),
  canonicalId: releases[0].id,
  confirmedIdentical: true,
};
const importBody = {
  buckets: [
    { ...releases[0], name: "Fixture release a updated" },
    {
      id: "admin-access-import-upcoming",
      name: "Fixture upcoming release",
      year: 2999,
      releaseDate: "2999-01-01",
      datePrecision: "day",
      destination: "Fixture destination",
      park: "Fixture park",
      notes: "Fixture import only",
    },
  ],
};
const endpoints = [
  { method: "GET", path: "/collectors/admin", error: "Admin access is not configured for this account." },
  { method: "GET", path: "/collectors/admin/designs", error: "Owner access is required." },
  { method: "POST", path: "/collectors/admin/designs", error: "Owner access is required." },
  { method: "POST", path: "/collectors/admin/import", error: "Admin access is not configured for this account." },
];

test("owner catalog API access control regression checks", async (t) => {
  const oldEmail = process.env.POPCORN_ADMIN_EMAIL;
  process.env.POPCORN_ADMIN_EMAIL = `  ${ownerEmail.toUpperCase()}  `;
  t.after(() => {
    if (oldEmail === undefined) delete process.env.POPCORN_ADMIN_EMAIL;
    else process.env.POPCORN_ADMIN_EMAIL = oldEmail;
  });

  const rollback = new Error("rollback isolated owner-access fixtures");
  await assert.rejects(db.transaction(async (tx) => {
    // Copy structure, never real rows. All SQL uses this connection and a
    // temp-only search path; nested design transactions use real savepoints.
    const tableNames = [
      "buckets", "collector_profiles", "bucket_states", "listings",
      "catalog_design_members", "catalog_design_history", "release_alert_deliveries",
    ];
    for (const name of tableNames) {
      await tx.execute(sql`
        CREATE TEMP TABLE ${sql.identifier(name)}
        (LIKE ${sql.identifier("public")}.${sql.identifier(name)}
          INCLUDING DEFAULTS INCLUDING INDEXES) ON COMMIT DROP
      `);
    }
    // LIKE defaults would share the real serial sequences. Never use them.
    await tx.execute(sql`
      ALTER TABLE pg_temp.catalog_design_history ALTER COLUMN id DROP DEFAULT
    `);
    await tx.execute(sql`
      ALTER TABLE pg_temp.catalog_design_history ALTER COLUMN id
      ADD GENERATED BY DEFAULT AS IDENTITY
    `);
    await tx.execute(sql`ALTER TABLE pg_temp.listings ALTER COLUMN id DROP DEFAULT`);
    await tx.execute(sql`
      ALTER TABLE pg_temp.release_alert_deliveries ALTER COLUMN id DROP DEFAULT
    `);
    await tx.execute(sql`
      ALTER TABLE pg_temp.release_alert_deliveries ALTER COLUMN id
      ADD GENERATED BY DEFAULT AS IDENTITY
    `);
    await tx.execute(sql`SET LOCAL search_path TO pg_temp`);
    for (const name of tableNames) {
      const [location] = (await tx.execute(sql`
        SELECT ${name}::regclass::oid =
          ${`pg_temp.${name}`}::regclass::oid AS isolated
      `)).rows;
      assert.equal(location.isolated, true, `${name} must resolve to fixtures only`);
    }

    await tx.insert(bucketsTable).values(releases);
    await tx.insert(collectorProfilesTable).values(profiles);
    await tx.insert(bucketStatesTable).values(releases.slice(0, 2).map(release => ({
      memberId: collectorId, bucketId: release.id, owned: true, wishlisted: true,
      updatedAt: joinedAt,
    })));
    await tx.insert(listingsTable).values({
      id: 1, bucketId: releases[0].id, memberId: collectorId,
      type: "sale", price: "12.00", condition: "Fixture condition",
      notes: "Fixture private listing", createdAt: joinedAt,
    });
    await tx.insert(catalogDesignMembersTable).values(releases.slice(0, 2).map(release => ({
      releaseId: release.id, canonicalId: releases[0].id,
      confirmedBy: ownerId, confirmedAt: joinedAt,
    })));
    await tx.insert(catalogDesignHistoryTable).values({
      confirmedBy: ownerId, confirmedAt: joinedAt, canonicalId: releases[0].id,
      releases: releases.slice(0, 2).map(release => ({
        id: release.id, name: release.name, year: release.year,
        releaseDate: release.releaseDate, destination: release.destination,
        park: release.park, previousCanonicalId: release.id,
      })),
    });

    const snapshot = async () => ({
      profiles: await tx.select().from(collectorProfilesTable).orderBy(collectorProfilesTable.id),
      states: await tx.select().from(bucketStatesTable).orderBy(bucketStatesTable.bucketId),
      listings: await tx.select().from(listingsTable).orderBy(listingsTable.id),
      releases: await tx.select().from(bucketsTable).orderBy(bucketsTable.id),
      members: await tx.select().from(catalogDesignMembersTable).orderBy(catalogDesignMembersTable.releaseId),
      history: await tx.select().from(catalogDesignHistoryTable).orderBy(catalogDesignHistoryTable.id),
      alerts: await tx.select().from(releaseAlertDeliveriesTable).orderBy(releaseAlertDeliveriesTable.id),
    });
    // Instrument every route-level DB entry point, not just response contents:
    // a handler must not read then discard private data after denying access.
    const spies = [
      mock.method(db, "select", tx.select.bind(tx)),
      mock.method(db, "insert", tx.insert.bind(tx)),
      mock.method(db, "update", tx.update.bind(tx)),
      mock.method(db, "delete", tx.delete.bind(tx)),
      mock.method(db, "execute", tx.execute.bind(tx)),
      mock.method(db, "transaction", tx.transaction.bind(tx)),
    ];
    let server: ReturnType<typeof createServer> | undefined;
    try {
      const { default: collectors } = await import("./collectors");
      const app = express();
      app.use(express.json());
      app.use("/api", collectors);
      server = createServer(app);
      server.listen(0, "127.0.0.1");
      await once(server, "listening");
      const address = server.address();
      assert.ok(address && typeof address === "object");
      const base = `http://127.0.0.1:${address.port}/api`;
      const request = (endpoint: typeof endpoints[number], user: string | null, body: unknown = combineBody) =>
        fetch(`${base}${endpoint.path}`, {
          method: endpoint.method,
          headers: {
            "content-type": "application/json",
            ...(user === null ? {} : { "x-test-user": user }),
          },
          ...(endpoint.method === "POST" ? { body: JSON.stringify(body) } : {}),
        });
      const assertDenied = async (
        endpoint: typeof endpoints[number], user: string | null, status: number,
        body: unknown = combineBody, lookupExpected = user !== null,
      ) => {
        const before = await snapshot();
        const calls = spies.map(spy => spy.mock.callCount());
        const lookups = getUser.mock.callCount();
        const response = await request(endpoint, user, body);
        assert.equal(response.status, status);
        assert.deepEqual(await response.json(), { error: endpoint.error });
        assert.deepEqual(spies.map(spy => spy.mock.callCount()), calls,
          "denied requests must not read or write through any database entry point");
        assert.equal(getUser.mock.callCount(), lookups + Number(lookupExpected));
        if (lookupExpected) assert.equal(getUser.mock.calls.at(-1)?.arguments[0], user);
        assert.equal(wakeAlertWorker.mock.callCount(), 0,
          "denied requests must not wake the release alert worker");
        assert.deepEqual(await snapshot(), before, "denied requests must leave every fixture unchanged");
      };

      for (const endpoint of endpoints) {
        await t.test(`${endpoint.method} ${endpoint.path}: anonymous 401`, async () => {
          await assertDenied(endpoint, null, 401);
        });
        await t.test(`${endpoint.method} ${endpoint.path}: signed-in non-owner 403`, async () => {
          await assertDenied(endpoint, collectorId, 403);
        });
        await t.test(`${endpoint.method} ${endpoint.path}: missing primary email is denied`, async () => {
          await assertDenied(endpoint, "admin-access-no-email", 403);
        });
        await t.test(`${endpoint.method} ${endpoint.path}: no configured owner fails closed`, async () => {
          const configured = process.env.POPCORN_ADMIN_EMAIL;
          try {
            for (const value of [undefined, "   "]) {
              if (value === undefined) delete process.env.POPCORN_ADMIN_EMAIL;
              else process.env.POPCORN_ADMIN_EMAIL = value;
              await assertDenied(endpoint, ownerId, 403, combineBody, true);
            }
          } finally {
            process.env.POPCORN_ADMIN_EMAIL = configured!;
          }
        });
      }
      await t.test("POST authorization precedes body validation", async () => {
        for (const body of [{}, { ...combineBody, confirmedIdentical: false }]) {
          await assertDenied(endpoints[2], null, 401, body);
          await assertDenied(endpoints[2], collectorId, 403, body);
        }
        for (const body of [{}, { buckets: [{ id: "invalid", name: "" }] }]) {
          await assertDenied(endpoints[3], null, 401, body);
          await assertDenied(endpoints[3], collectorId, 403, body);
        }
      });
      await t.test("owner stats include private profiles and design-deduplicated counts", async () => {
        const before = await snapshot();
        const response = await request(endpoints[0], ownerId);
        assert.equal(response.status, 200);
        const result = GetAdminStatsResponse.parse(await response.json());
        assert.deepEqual({ ...result, members: undefined }, {
          signups: 2, ownedCount: 1, wishlistCount: 1, listingCount: 1, members: undefined,
        });
        assert.deepEqual(result.members.sort((a: { id: string }, b: { id: string }) => a.id.localeCompare(b.id)),
          profiles.map(profile => ({
            id: profile.id, name: profile.name, email: profile.email, phone: profile.phone, memberType: null,
            joinedAt: joinedAt.toISOString(), wishlistPrivate: false, shareCollection: false, showContact: false,
            releaseEmails: false, isAdmin: profile.id === ownerId,
          })).sort((a, b) => a.id.localeCompare(b.id)));
        assert.equal(getUser.mock.calls.at(-1)?.arguments[0], ownerId);
        assert.deepEqual(await snapshot(), before);
      });
      await t.test("the approved second owner can read the owner dashboard and catalog steward", async () => {
        const before = await snapshot();
        for (const endpoint of endpoints.slice(0, 2)) {
          const response = await request(endpoint, "approved-second-owner");
          assert.equal(response.status, 200);
        }
        assert.deepEqual(await snapshot(), before);
      });
      await t.test("owner can list grouped designs without changing membership or history", async () => {
        const before = await snapshot();
        const response = await request(endpoints[1], ownerId);
        assert.equal(response.status, 200);
        const result = await response.json() as { id: string; releases: { id: string }[] }[];
        assert.equal(result.length, 2);
        assert.deepEqual(result.map(design => design.id).sort(), [releases[0].id, releases[2].id]);
        assert.deepEqual(result.find(design => design.id === releases[0].id)!.releases.map(release => release.id).sort(),
          releases.slice(0, 2).map(release => release.id));
        assert.deepEqual(await snapshot(), before);
      });
      await t.test("owner combination persists real membership and one attributed history snapshot", async () => {
        const before = await snapshot();
        const response = await request(endpoints[2], ownerId);
        assert.equal(response.status, 200);
        const result = CombineCatalogDesignsResponse.parse(await response.json());
        assert.equal(result.id, combineBody.canonicalId);
        assert.deepEqual(result.releases.map((release: { id: string }) => release.id).sort(), combineBody.releaseIds);
        const after = await snapshot();
        assert.deepEqual(after.profiles, before.profiles);
        assert.deepEqual(after.states, before.states);
        assert.deepEqual(after.listings, before.listings);
        assert.deepEqual(after.releases, before.releases);
        assert.equal(after.members.length, 3);
        assert.equal(after.history.length, before.history.length + 1);
        assert.deepEqual(after.history[0], before.history[0]);
        const confirmation = after.history.at(-1)!;
        assert.equal(confirmation.confirmedBy, ownerId);
        assert.equal(confirmation.canonicalId, combineBody.canonicalId);
        assert.deepEqual(confirmation.releases, releases.map((release, index) => ({
          id: release.id, name: release.name, year: release.year, releaseDate: null,
          destination: release.destination, park: release.park,
          previousCanonicalId: index < 2 ? releases[0].id : release.id,
        })));
        assert.deepEqual(after.members, releases.map(release => ({
          releaseId: release.id, canonicalId: combineBody.canonicalId,
          confirmedBy: ownerId, confirmedAt: confirmation.confirmedAt,
        })));
        const refreshed = await request(endpoints[1], ownerId);
        assert.equal(refreshed.status, 200);
        assert.deepEqual(await refreshed.json(), [result]);
      });
      await t.test("unreviewed differently named upcoming records import without requesting alerts", async () => {
        await tx.insert(collectorProfilesTable).values({
          id: "admin-access-unreviewed-member", name: "Fixture opted-in",
          email: "unreviewed@example.invalid", phone: "fixture-phone",
          releaseEmails: true, groupConfirmed: true,
        });
        const before = await snapshot();
        const wakes = wakeAlertWorker.mock.callCount();
        const response = await request(endpoints[3], ownerId, {
          buckets: [{
            id: "admin-access-renamed-unreviewed", name: "Fixture differently named re-release",
            year: 2999, releaseDate: "2999-01-01",
            destination: "Fixture destination", park: "Fixture park",
            confirmedNewDesign: true,
          }],
        });
        assert.equal(response.status, 200);
        const after = await snapshot();
        assert.equal(after.releases.length, before.releases.length + 1);
        assert.deepEqual(after.alerts, before.alerts);
        assert.equal(wakeAlertWorker.mock.callCount(), wakes);
        await tx.delete(collectorProfilesTable).where(eq(collectorProfilesTable.id, "admin-access-unreviewed-member"));
      });
      await t.test("owner-confirmed new designs queue alerts only for opted-in members", async () => {
        const optedInId = "admin-access-opted-in";
        const secondOptedInId = "admin-access-second-opted-in";
        await tx.insert(collectorProfilesTable).values([
          {
            id: optedInId, name: "Fixture opted-in collector", email: "opted-in@example.invalid",
            phone: "fixture-opted-in-phone", joinedAt, shareCollection: false,
            showContact: false, releaseEmails: true, groupConfirmed: true,
          },
          {
            id: secondOptedInId, name: "Fixture second opted-in collector",
            email: "second-opted-in@example.invalid", phone: "fixture-second-opted-in-phone",
            joinedAt, shareCollection: false, showContact: false,
            releaseEmails: true, groupConfirmed: true,
          },
          {
            id: "admin-access-empty-email", name: "Fixture member without email",
            email: "", phone: "fixture-empty-email-phone", joinedAt,
            shareCollection: false, showContact: false, releaseEmails: true, groupConfirmed: true,
          },
        ]);
        const before = await snapshot();
        const wakes = wakeAlertWorker.mock.callCount();
        const importPayload = {
          confirmedNewDesignReleaseIds: [
            "admin-access-import-upcoming",
            // Even explicit confirmation must not override known-repeat checks.
            "admin-access-import-rerelease",
            "24", "28",
          ],
          buckets: [
            ...importBody.buckets,
            {
              id: "24", name: "Fixture confirmed release 24", year: 2010,
              destination: "Fixture destination", park: "Fixture park",
            },
            {
              id: "28", name: "Fixture confirmed release 28", year: 2011,
              destination: "Fixture destination", park: "Fixture park",
            },
            {
              id: "admin-access-import-rerelease",
              name: "Fixture release a updated",
              year: 2999,
              releaseDate: "2999-01-02",
              datePrecision: "day",
              destination: "Fixture re-release destination",
              park: "Fixture re-release park",
              notes: "Same design, later release",
            },
          ],
        };
        const response = await request(endpoints[3], ownerId, importPayload);
        assert.equal(response.status, 200);
        const result = ImportCatalogResponse.parse(await response.json());
        assert.equal(result.releaseCount, before.releases.length + 4);
        assert.equal(result.memberCount, before.profiles.length);
        assert.equal(result.listingCount, before.listings.length);
        const after = await snapshot();
        assert.deepEqual(after.states, before.states);
        assert.deepEqual(after.listings, before.listings);
        assert.deepEqual(after.releases.find(release => release.id === releases[0].id), {
          ...releases[0], name: "Fixture release a updated",
        });
        assert.equal(after.releases.length, before.releases.length + 4);
        assert.deepEqual(
          after.members.filter(member => ["24", "28"].includes(member.releaseId))
            .map(({ releaseId, canonicalId, confirmedBy }) => ({ releaseId, canonicalId, confirmedBy })),
          [
            { releaseId: "24", canonicalId: "24", confirmedBy: "prior-owner-confirmation" },
            { releaseId: "28", canonicalId: "24", confirmedBy: "prior-owner-confirmation" },
          ],
          "successful imports must persist applicable owner-confirmed design membership",
        );
        assert.deepEqual(
          after.alerts.map(({ memberId, bucketId }) => ({ memberId, bucketId }))
            .sort((a, b) => a.memberId.localeCompare(b.memberId)),
          [
            { memberId: optedInId, bucketId: "admin-access-import-upcoming" },
            { memberId: secondOptedInId, bucketId: "admin-access-import-upcoming" },
          ].sort((a, b) => a.memberId.localeCompare(b.memberId)),
          "only the genuinely new upcoming design should be queued, not its re-release",
        );
        assert.equal(after.alerts.some((alert) => alert.memberId === "admin-access-empty-email"), false);
        assert.ok(after.alerts.every(alert =>
          alert.newDesignConfirmedBy === ownerId && alert.newDesignConfirmedAt instanceof Date));
        assert.ok(after.alerts.every(alert =>
          JSON.stringify(alert.confirmedDesignReleaseIds) === JSON.stringify(["admin-access-import-upcoming"])));
        assert.equal(wakeAlertWorker.mock.callCount(), wakes + 1);
        assert.equal(getUser.mock.calls.at(-1)?.arguments[0], ownerId);

        const repeatedResponse = await request(endpoints[3], ownerId, importPayload);
        assert.equal(repeatedResponse.status, 200);
        assert.equal(ImportCatalogResponse.parse(await repeatedResponse.json()).releaseCount, result.releaseCount);
        const afterRepeat = await snapshot();
        assert.deepEqual(
          afterRepeat.alerts.map(({ memberId, bucketId }) => ({ memberId, bucketId })),
          after.alerts.map(({ memberId, bucketId }) => ({ memberId, bucketId }))
            .sort((a, b) => a.memberId.localeCompare(b.memberId)),
          "re-importing an upcoming release must not create duplicate collector deliveries",
        );
        assert.equal(
          wakeAlertWorker.mock.callCount(), wakes + 1,
          "re-importing an existing release must not wake the alert worker again",
        );
      });
      await t.test("failed post-import design setup rolls back catalog and alert changes", async () => {
        const failedReleaseId = "admin-access-import-design-failure";
        const before = await snapshot();
        const wakes = wakeAlertWorker.mock.callCount();
        failDesignSeedForBucket = failedReleaseId;
        try {
          const response = await request(endpoints[3], ownerId, {
            buckets: [
              { ...releases[0], name: "Must roll back with failed import" },
              {
                id: failedReleaseId,
                name: "Fixture failing upcoming release",
                year: 2999,
                releaseDate: "2999-01-01",
                datePrecision: "day",
                destination: "Fixture destination",
                park: "Fixture park",
                notes: "Fixture import only",
              },
            ],
          });
          assert.equal(response.status, 500);
          const after = await snapshot();
          assert.deepEqual(after, before,
            "catalog updates, alert rows, and partially written design membership must all roll back");
          assert.equal(wakeAlertWorker.mock.callCount(), wakes,
            "failed imports must not wake the release alert worker");
        } finally {
          failDesignSeedForBucket = null;
        }
      });
    } finally {
      if (server) {
        await new Promise<void>((resolve, reject) => {
          server!.close(error => error ? reject(error) : resolve());
          server!.closeAllConnections();
        });
      }
      for (const spy of spies) spy.mock.restore();
    }
    throw rollback;
  }), error => error === rollback);
});
