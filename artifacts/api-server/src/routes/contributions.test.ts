import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer } from "node:http";
import { after, mock, test } from "node:test";
import express, { type Request } from "express";
import { eq, sql } from "drizzle-orm";
import {
  bucketContributionsTable, bucketsTable, collectorProfilesTable, contributionUploadsTable, db, pool,
} from "@workspace/db";

const ownerId = "contribution-fixture-owner";
const submitterId = "contribution-fixture-submitter";
const strangerId = "contribution-fixture-stranger";
const ownerEmail = "fixture-owner@example.invalid";
const getUser = mock.fn(async (id: string) => ({
  primaryEmailAddress: {
    emailAddress: id === ownerId ? ownerEmail : "fixture-stranger@example.invalid",
  },
}));
const getObjectEntityFile = mock.fn(async (path: string) => ({ path }));
const downloadObject = mock.fn(async (_file?: unknown, _cacheTtlSec?: number) => new Response(
  new Uint8Array([0x66, 0x69, 0x78, 0x74, 0x75, 0x72, 0x65]),
  { headers: { "Content-Type": "image/jpeg" } },
));

mock.module("@clerk/express", {
  namedExports: {
    getAuth: (req: Request) => ({ userId: req.get("x-test-user") ?? null }),
    clerkClient: { users: { getUser } },
  },
});
mock.module(new URL("../lib/objectStorage.ts", import.meta.url).href, {
  namedExports: {
    ObjectStorageService: class {
      getObjectEntityUploadURL() { return Promise.resolve("https://storage.example.invalid/upload"); }
      normalizeObjectEntityPath() { return "/objects/uploads/fixture"; }
      getObjectEntityFile(path: string) { return getObjectEntityFile(path); }
      downloadObject(file: unknown, cacheTtlSec?: number) {
        return downloadObject(file, cacheTtlSec);
      }
    },
  },
});

after(async () => {
  mock.restoreAll();
  await pool.end();
});

const fixtureDate = new Date("2026-01-01T12:00:00.000Z");
const bucketId = "contribution-fixture-bucket";
const contributions = [
  {
    id: 101, memberId: submitterId, status: "pending",
    information: "Private pending fixture", reviewNote: "Pending private note",
  },
  {
    id: 102, memberId: submitterId, status: "rejected",
    information: "Private rejected fixture", reviewNote: "Rejected private note",
  },
  {
    id: 103, memberId: submitterId, status: "approved",
    information: "Approved public fixture", reviewNote: "Approved review note",
  },
  {
    id: 104, memberId: submitterId, status: "pending",
    information: "Owner review fixture", reviewNote: "",
  },
].map((contribution) => ({
  bucketId, photoPath: `/objects/contributions/fixture-${contribution.id}`,
  createdAt: fixtureDate, reviewedAt: null, reviewedBy: null, ...contribution,
}));

test("contribution review and photo routes enforce owner and submission privacy", async (t) => {
  const oldAdminEmail = process.env.POPCORN_ADMIN_EMAIL;
  process.env.POPCORN_ADMIN_EMAIL = ownerEmail;
  t.after(() => {
    if (oldAdminEmail === undefined) delete process.env.POPCORN_ADMIN_EMAIL;
    else process.env.POPCORN_ADMIN_EMAIL = oldAdminEmail;
  });

  const rollback = new Error("rollback isolated contribution route fixtures");
  await assert.rejects(db.transaction(async (tx) => {
    const tableNames = [
      "buckets", "collector_profiles", "catalog_design_members", "bucket_contributions", "contribution_uploads",
    ];
    for (const name of tableNames) {
      await tx.execute(sql`
        CREATE TEMP TABLE ${sql.identifier(name)}
        (LIKE ${sql.identifier("public")}.${sql.identifier(name)}
          INCLUDING DEFAULTS INCLUDING CONSTRAINTS) ON COMMIT DROP
      `);
    }
    await tx.execute(sql`SET LOCAL search_path TO pg_temp`);
    for (const name of tableNames) {
      const [location] = (await tx.execute(sql`
        SELECT ${name}::regclass::oid =
          ${`pg_temp.${name}`}::regclass::oid AS isolated
      `)).rows;
      assert.equal(location.isolated, true, `${name} must resolve to a fixture-only temporary table`);
    }

    await tx.insert(bucketsTable).values({
      id: bucketId, name: "Fixture bucket, not catalog data", year: 2026,
      destination: "Fixture destination", park: "Fixture park", datePrecision: "day",
      notes: "Fixture only", characters: [], seasons: [], festivals: [], owned: false, releaseHistory: [],
    });
    await tx.insert(collectorProfilesTable).values([
      ownerId, submitterId, strangerId,
    ].map((id) => ({
      id, name: `Fixture ${id}`, email: `${id}@example.invalid`, phone: "fixture-phone",
      joinedAt: fixtureDate, shareCollection: false, showContact: false,
      releaseEmails: false, groupConfirmed: true,
    })));
    await tx.insert(bucketContributionsTable).values(contributions);

    // Route handlers use the current transaction's temporary tables only.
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
      const { default: contributionsRouter } = await import("./contributions");
      const app = express();
      app.use(express.json());
      app.use("/api", contributionsRouter);
      server = createServer(app);
      server.listen(0, "127.0.0.1");
      await once(server, "listening");
      const address = server.address();
      assert.ok(address && typeof address === "object");
      const base = `http://127.0.0.1:${address.port}/api/collectors`;
      const request = (path: string, userId: string | null, method = "GET", body?: unknown) =>
        fetch(`${base}${path}`, {
          method,
          headers: {
            ...(userId === null ? {} : { "x-test-user": userId }),
            ...(body === undefined ? {} : { "content-type": "application/json" }),
          },
          ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        });
      const snapshot = () => tx.select().from(bucketContributionsTable)
        .orderBy(bucketContributionsTable.id);
      const reviewUrl = "/admin/contributions";
      const photoUrl = (id: number) => `/contributions/${id}/photo`;
      const reviewBody = { decision: "approved", reviewNote: " Approved by owner " };

      await t.test("anonymous and non-owner review requests deny before database access", async () => {
        for (const [userId, expectedStatus] of [[null, 401], [strangerId, 403]] as const) {
          for (const [path, method, body] of [
            [reviewUrl, "GET", undefined],
            [`${reviewUrl}/101`, "PATCH", reviewBody],
          ] as const) {
            const before = await snapshot();
            const databaseCalls = spies.map((spy) => spy.mock.callCount());
            const response = await request(path, userId, method, body);
            assert.equal(response.status, expectedStatus);
            assert.equal((await response.json() as { error: string }).error,
              "Only the app owner can review contributions.");
            assert.deepEqual(spies.map((spy) => spy.mock.callCount()), databaseCalls,
              "denied review requests must not read review data or write approval status");
            assert.deepEqual(await snapshot(), before, "denied review requests must leave all fixtures unchanged");
          }
        }
      });

      await t.test("owner can read private review details and approve a pending contribution", async () => {
        const queueResponse = await request(reviewUrl, ownerId);
        assert.equal(queueResponse.status, 200);
        const queue = await queueResponse.json() as {
          id: string; status: string; reviewNote: string; memberEmail: string;
        }[];
        assert.equal(queue.length, contributions.length);
        assert.equal(queue.find((row) => row.id === "101")?.reviewNote, "Pending private note");
        assert.equal(queue.find((row) => row.id === "101")?.memberEmail, `${submitterId}@example.invalid`);

        const response = await request(`${reviewUrl}/104`, ownerId, "PATCH", reviewBody);
        assert.equal(response.status, 200);
        assert.deepEqual(await response.json(), { success: true });
        const reviewed = (await snapshot()).find((row) => row.id === 104);
        assert.ok(reviewed);
        assert.equal(reviewed.status, "approved");
        assert.equal(reviewed.reviewNote, "Approved by owner");
        assert.equal(reviewed.reviewedBy, ownerId);
        assert.ok(reviewed.reviewedAt instanceof Date);
      });

      await t.test("pending and rejected photos are visible only to submitter and owner", async () => {
        for (const id of [101, 102]) {
          for (const userId of [null, strangerId]) {
            const fileCalls = getObjectEntityFile.mock.callCount();
            const downloadCalls = downloadObject.mock.callCount();
            const response = await request(photoUrl(id), userId);
            assert.equal(response.status, 404);
            assert.deepEqual(await response.json(), { error: "Photo not found." });
            assert.equal(getObjectEntityFile.mock.callCount(), fileCalls,
              "unauthorized viewers must not resolve the private object");
            assert.equal(downloadObject.mock.callCount(), downloadCalls,
              "unauthorized viewers must never fetch object bytes");
          }

          for (const userId of [submitterId, ownerId]) {
            const response = await request(photoUrl(id), userId);
            assert.equal(response.status, 200);
            assert.deepEqual([...new Uint8Array(await response.arrayBuffer())],
              [0x66, 0x69, 0x78, 0x74, 0x75, 0x72, 0x65]);
          }
        }
      });

      await t.test("approved photos follow the public policy without a signed-in profile", async () => {
        const response = await request(photoUrl(103), null);
        assert.equal(response.status, 200);
        assert.equal(response.headers.get("cache-control"), "private, no-store");
        assert.deepEqual([...new Uint8Array(await response.arrayBuffer())],
          [0x66, 0x69, 0x78, 0x74, 0x75, 0x72, 0x65]);
      });

      await t.test("marketplace uploads have a separate daily quota from bucket-contribution photos", async () => {
        const recent = new Date();
        await tx.insert(contributionUploadsTable).values(Array.from({ length: 30 }, (_, index) => ({
          id: `contribution-quota-${index}`, memberId: submitterId, purpose: "contribution",
          objectPath: `/objects/uploads/contribution-${index}`, contentType: "image/jpeg", size: 100,
          createdAt: recent,
        })));

        const listingUpload = await request("/contribution-uploads", submitterId, "POST", {
          contentType: "image/jpeg", size: 100, purpose: "listing",
        });
        assert.equal(listingUpload.status, 200, "existing contribution uploads must not block a marketplace photo");
        const listing = (await listingUpload.json()) as { uploadId: string };
        const storedListingUpload = (await tx.select().from(contributionUploadsTable))
          .find((row) => row.id === listing.uploadId);
        assert.equal(storedListingUpload?.purpose, "listing");

        const contributionUpload = await request("/contribution-uploads", submitterId, "POST", {
          contentType: "image/jpeg", size: 100, purpose: "contribution",
        });
        assert.equal(contributionUpload.status, 429, "the existing 30-per-day contribution cap must remain in force");

        const listingUploadRow = (await tx.select().from(contributionUploadsTable))
          .find((row) => row.id === listing.uploadId);
        assert.ok(listingUploadRow);
        await tx.update(contributionUploadsTable)
          .set({ consumedAt: recent })
          .where(eq(contributionUploadsTable.id, listing.uploadId));

        await tx.insert(contributionUploadsTable).values(Array.from({ length: 48 }, (_, index) => ({
          id: `listing-quota-${index}`, memberId: submitterId, purpose: "listing",
          objectPath: `/objects/listing-photos/listing-${index}`, contentType: "image/jpeg", size: 100,
          createdAt: recent, consumedAt: recent,
        })));
        await tx.insert(contributionUploadsTable).values(Array.from({ length: 5 }, (_, index) => ({
          id: `listing-abandoned-${index}`, memberId: submitterId, purpose: "listing",
          objectPath: `/objects/uploads/abandoned-${index}`, contentType: "image/jpeg", size: 100,
          createdAt: new Date(recent.getTime() - 2 * 60 * 60 * 1000),
        })));
        const fiftiethListingUpload = await request("/contribution-uploads", submitterId, "POST", {
          contentType: "image/jpeg", size: 100, purpose: "listing",
        });
        assert.equal(fiftiethListingUpload.status, 200, "expired, abandoned uploads do not consume quota");

        const cappedListingUpload = await request("/contribution-uploads", submitterId, "POST", {
          contentType: "image/jpeg", size: 100, purpose: "listing",
        });
        assert.equal(cappedListingUpload.status, 429, "50 attached marketplace photos remain the daily abuse limit");
        assert.deepEqual(await cappedListingUpload.json(), {
          error: "Daily marketplace photo upload limit reached (50 photos per 24 hours). Please try again later.",
        });
      });
    } finally {
      if (server) {
        await new Promise<void>((resolve, reject) => {
          server!.close((error) => error ? reject(error) : resolve());
          server!.closeAllConnections();
        });
      }
      for (const spy of spies) spy.mock.restore();
    }
    throw rollback;
  }), (error) => error === rollback);
});
