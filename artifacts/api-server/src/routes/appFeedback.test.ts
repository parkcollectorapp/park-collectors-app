import assert from "node:assert/strict";
import { once } from "node:events";
import { after, mock, test } from "node:test";
import express from "express";
import {
  GetAppFeedbackStatusResponse,
  GetOwnerAppFeedbackResponse,
} from "@workspace/api-zod";

const profiles = new Map([
  ["member-1", "Pat Collector"],
  ["owner", "Owner"],
]);
const feedback = new Map<string, {
  rating: number | null;
  likes: string | null;
  dislikes: string | null;
  improvements: string | null;
  submittedAt: string | null;
  dismissed: boolean;
  emailStatus: "pending" | "sending" | "retry" | "sent" | "failed";
  emailSentAt: string | null;
}>();
let feedbackReads = 0;

mock.module("@workspace/db", { namedExports: {
  pool: {
    query: async (query: string, values: unknown[] = []) => {
      const sql = query.replace(/\s+/g, " ").trim();
      if (sql.startsWith("SELECT id FROM collector_profiles")) {
        const id = String(values[0]);
        return { rows: profiles.has(id) ? [{ id }] : [], rowCount: profiles.has(id) ? 1 : 0 };
      }
      if (sql.startsWith("SELECT member_id FROM member_app_feedback WHERE")) {
        feedbackReads++;
        const id = String(values[0]);
        return { rows: feedback.has(id) ? [{ member_id: id }] : [], rowCount: feedback.has(id) ? 1 : 0 };
      }
      if (sql.startsWith("INSERT INTO member_app_feedback (member_id,dismissed_at)")) {
        const id = String(values[0]);
        if (!feedback.has(id)) feedback.set(id, {
          rating: null, likes: null, dislikes: null, improvements: null, submittedAt: null, dismissed: true,
          emailStatus: "pending", emailSentAt: null,
        });
        return { rows: [], rowCount: 1 };
      }
      if (sql.startsWith("INSERT INTO member_app_feedback")) {
        const id = String(values[0]);
        const old = feedback.get(id);
        if (old?.submittedAt) return { rows: [], rowCount: 0 };
        feedback.set(id, {
          rating: Number(values[1]),
          likes: String(values[2]) || null,
          dislikes: String(values[3]) || null,
          improvements: String(values[4]) || null,
          submittedAt: "2026-12-14T12:00:00.000Z",
          dismissed: false,
          emailStatus: "pending",
          emailSentAt: null,
        });
        return { rows: [{ member_id: id }], rowCount: 1 };
      }
      if (sql.includes("FROM member_app_feedback f")) {
        const rows = [...feedback.entries()]
          .filter(([, entry]) => entry.submittedAt)
          .map(([member_id, entry]) => ({
            member_id,
            member_name: profiles.get(member_id),
            rating: entry.rating,
            likes: entry.likes,
            dislikes: entry.dislikes,
            improvements: entry.improvements,
            submitted_at: entry.submittedAt,
            email_status: entry.emailStatus,
            email_sent_at: entry.emailSentAt,
          }));
        return { rows, rowCount: rows.length };
      }
      throw new Error(`Unexpected query in app feedback test: ${sql}`);
    },
  },
} });
mock.module(new URL("../lib/collectorAccess.ts", import.meta.url).href, { namedExports: {
  currentUserId: (req: express.Request) => req.get("x-fixture-user") ?? null,
  getAdminEmail: async (req: express.Request) =>
    req.get("x-fixture-user") === "owner" ? "owner@example.invalid" : null,
} });
after(() => mock.restoreAll());

test("feedback status requires a completed signed-in profile and is one-time", async () => {
  const router = (await import("./appFeedback")).default;
  const app = express();
  app.use(express.json());
  app.use(router);
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  try {
    const address = server.address() as { port: number };
    const request = (user?: string) => fetch(`http://127.0.0.1:${address.port}/collectors/app-feedback/status`, {
      headers: user ? { "x-fixture-user": user } : {},
    });
    const beforeReads = feedbackReads;
    assert.equal((await request()).status, 401);
    assert.equal((await request("missing-profile")).status, 403);
    assert.equal(feedbackReads, beforeReads, "unauthorized members do not read feedback state");

    const first = await request("member-1");
    assert.equal(first.status, 200);
    assert.equal(GetAppFeedbackStatusResponse.parse(await first.json()).shouldPrompt, true);
    const dismissed = await fetch(`http://127.0.0.1:${address.port}/collectors/app-feedback/dismiss`, {
      method: "POST",
      headers: { "x-fixture-user": "member-1" },
    });
    assert.equal(dismissed.status, 200);
    const afterDismissal = await request("member-1");
    assert.deepEqual(GetAppFeedbackStatusResponse.parse(await afterDismissal.json()), { shouldPrompt: false });
  } finally {
    await new Promise<void>(resolve => server.close(() => resolve()));
  }
});

test("feedback accepts one member submission and exposes it only to the owner", async () => {
  const router = (await import("./appFeedback")).default;
  const app = express();
  app.use(express.json());
  app.use(router);
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  try {
    const address = server.address() as { port: number };
    const url = `http://127.0.0.1:${address.port}`;
    const post = (body: unknown) => fetch(`${url}/collectors/app-feedback`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-fixture-user": "member-1" },
      body: JSON.stringify(body),
    });
    assert.equal((await post({ rating: 6, likes: "", dislikes: "", improvements: "" })).status, 400);
    const submitted = await post({
      rating: 5,
      likes: "Helpful catalog",
      dislikes: "Search is slow",
      improvements: "Add more filters",
    });
    assert.equal(submitted.status, 200);
    assert.equal((await post({ rating: 4, likes: "", dislikes: "", improvements: "" })).status, 409);

    const memberList = await fetch(`${url}/collectors/admin/app-feedback`, {
      headers: { "x-fixture-user": "member-1" },
    });
    assert.equal(memberList.status, 403);
    const ownerList = await fetch(`${url}/collectors/admin/app-feedback`, {
      headers: { "x-fixture-user": "owner" },
    });
    assert.equal(ownerList.status, 200);
    assert.equal(ownerList.headers.get("cache-control"), "private, no-store");
    const entries = GetOwnerAppFeedbackResponse.parse(await ownerList.json());
    assert.equal(entries.length, 1);
    assert.equal(entries[0].memberName, "Pat Collector");
    assert.equal(entries[0].rating, 5);
    assert.equal(entries[0].likes, "Helpful catalog");
    assert.equal(entries[0].improvements, "Add more filters");
    assert.equal(entries[0].emailStatus, "pending");
    assert.equal(entries[0].emailSentAt, null);
    assert.equal(JSON.stringify(entries).includes("@"), false, "feedback inbox does not expose email");
  } finally {
    await new Promise<void>(resolve => server.close(() => resolve()));
  }
});
