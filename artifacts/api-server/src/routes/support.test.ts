import assert from "node:assert/strict";
import { once } from "node:events";
import { after, mock, test } from "node:test";
import express from "express";

type Profile = { id: string; name: string; email: string };
type StoredMessage = {
  id: string;
  sender_profile_id: string;
  sender_name: string;
  sender_email: string;
  subject: string | null;
  message: string;
  created_at: Date;
  read_at: Date | null;
};

const profiles: Profile[] = [
  { id: "member-1", name: "Pat Collector", email: "pat@example.invalid" },
  { id: "owner-1", name: "Owner One", email: "owner@example.invalid" },
  { id: "owner-2", name: "Owner Two", email: "mitch@example.invalid" },
];
const messages: StoredMessage[] = [];
const notificationEvents: Array<{ id: string; member_id: string; kind: string; source_id: string }> = [];
const sentEmails: Array<{ to: string; body: Record<string, unknown> }> = [];
let failEmailDelivery = false;

mock.module("@workspace/db", {
  namedExports: {
    pool: {
      query: async (query: string, values: unknown[] = []) => {
        const sql = query.replace(/\s+/g, " ").trim();
        if (sql.startsWith("SELECT id,name,email FROM collector_profiles WHERE id=$1")) {
          const profile = profiles.find(item => item.id === values[0]);
          return { rows: profile ? [profile] : [], rowCount: profile ? 1 : 0 };
        }
        if (sql === "SELECT id,email FROM collector_profiles") {
          return { rows: profiles.map(({ id, email }) => ({ id, email })), rowCount: profiles.length };
        }
        if (sql.startsWith("INSERT INTO support_messages")) {
          const [id, sender_profile_id, sender_name, sender_email, subject, message] = values;
          messages.push({
            id: String(id),
            sender_profile_id: String(sender_profile_id),
            sender_name: String(sender_name),
            sender_email: String(sender_email),
            subject: subject === null ? null : String(subject),
            message: String(message),
            created_at: new Date(Date.parse("2026-12-23T12:00:00.000Z") + messages.length * 60_000),
            read_at: null,
          });
          return { rows: [], rowCount: 1 };
        }
        if (sql.startsWith("INSERT INTO member_notification_events")) {
          const [id, member_id, source_id] = values;
          notificationEvents.push({ id: String(id), member_id: String(member_id), kind: "support_message", source_id: String(source_id) });
          return { rows: [], rowCount: 1 };
        }
        if (sql.includes("FROM support_messages ORDER BY created_at DESC,id DESC")) {
          return {
            rows: [...messages].sort((a, b) => b.created_at.getTime() - a.created_at.getTime()),
            rowCount: messages.length,
          };
        }
        if (sql.startsWith("SELECT count(*)::int AS unread_count FROM support_messages")) {
          return { rows: [{ unread_count: messages.filter(message => !message.read_at).length }], rowCount: 1 };
        }
        if (sql.startsWith("UPDATE support_messages SET read_at=COALESCE(read_at,now())")) {
          const message = messages.find(item => item.id === values[0]);
          if (!message) return { rows: [], rowCount: 0 };
          message.read_at ??= new Date("2026-12-23T12:05:00.000Z");
          return { rows: [{ id: message.id, read_at: message.read_at }], rowCount: 1 };
        }
        throw new Error(`Unexpected support test query: ${sql}`);
      },
    },
  },
});

mock.module(new URL("../lib/collectorAccess.ts", import.meta.url).href, {
  namedExports: {
    currentUserId: (req: express.Request) => req.get("x-fixture-user") ?? null,
    getAdminEmail: async (req: express.Request) => {
      if (req.get("x-fixture-user") === "owner-1") return "owner@example.invalid";
      if (req.get("x-fixture-user") === "owner-2") return "mitch@example.invalid";
      return null;
    },
    isAdminEmail: (email: string) => ["owner@example.invalid", "mitch@example.invalid"].includes(email),
  },
});

mock.module(new URL("../lib/emailSender.ts", import.meta.url).href, {
  namedExports: { appEmailSender: () => "The Park Collectors App <support@example.invalid>" },
});
mock.module(new URL("../lib/resendTransport.ts", import.meta.url).href, {
  namedExports: {
    proxyResend: async (_path: string, options: { body?: { to?: string } }) => {
      if (failEmailDelivery) throw new Error("simulated Resend outage");
      sentEmails.push({ to: String(options.body?.to), body: options.body as Record<string, unknown> });
      return new Response(JSON.stringify({ id: "resend-message-id" }), { status: 200 });
    },
  },
});

const router = (await import("./support")).default;
const app = express();
app.use(express.json());
app.use(router);
const server = app.listen(0, "127.0.0.1");
await once(server, "listening");
const address = server.address() as { port: number };
const baseUrl = `http://127.0.0.1:${address.port}`;

after(async () => {
  await new Promise<void>(resolve => server.close(() => resolve()));
  mock.restoreAll();
});

test("unauthenticated member cannot create a support message", async () => {
  const response = await fetch(`${baseUrl}/support/messages`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ message: "I need help." }),
  });
  assert.equal(response.status, 401);
  assert.equal(messages.length, 0);
});

test("member message is saved and notifies and emails both owners", async () => {
  const response = await fetch(`${baseUrl}/support/messages`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-fixture-user": "member-1" },
    body: JSON.stringify({ subject: "Catalog question", message: "Please help with my collection." }),
  });
  assert.equal(response.status, 201);
  const saved = await response.json() as { id: string; success: boolean };
  assert.equal(saved.success, true);
  assert.equal(messages.length, 1);
  assert.equal(messages[0].sender_profile_id, "member-1");
  assert.equal(messages[0].sender_email, "pat@example.invalid");

  assert.deepEqual(notificationEvents.map(event => event.member_id).sort(), ["owner-1", "owner-2"]);
  assert.ok(notificationEvents.every(event => event.kind === "support_message" && event.source_id === saved.id));
  assert.deepEqual(sentEmails.map(email => email.to).sort(), ["mitch@example.invalid", "owner@example.invalid"]);
  assert.ok(sentEmails.every(email => email.body.reply_to === "pat@example.invalid"));
  assert.ok(sentEmails.every(email => String(email.body.subject).includes("Pat Collector")));
  assert.ok(sentEmails.every(email => String(email.body.text).includes("Please help with my collection.")));
});

test("email failures after persistence do not fail the member request", async () => {
  failEmailDelivery = true;
  try {
    const response = await fetch(`${baseUrl}/support/messages`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-fixture-user": "member-1" },
      body: JSON.stringify({ message: "The email provider is temporarily unavailable." }),
    });
    assert.equal(response.status, 201);
    assert.equal(messages.length, 2);
    assert.equal(notificationEvents.length, 4);
  } finally {
    failEmailDelivery = false;
  }
});

test("non-admin cannot list support messages", async () => {
  const response = await fetch(`${baseUrl}/support/messages`, {
    headers: { "x-fixture-user": "member-1" },
  });
  assert.equal(response.status, 403);
});

test("admin can list support messages newest first with sender and read state", async () => {
  const response = await fetch(`${baseUrl}/support/messages`, {
    headers: { "x-fixture-user": "owner-1" },
  });
  assert.equal(response.status, 200);
  const rows = await response.json() as Array<Record<string, unknown>>;
  assert.equal(rows.length, 2);
  assert.equal(rows[0].message, "The email provider is temporarily unavailable.");
  assert.equal(rows[1].senderName, "Pat Collector");
  assert.equal(rows[1].senderEmail, "pat@example.invalid");
  assert.equal(rows[1].subject, "Catalog question");
  assert.equal(rows[1].isRead, false);
  assert.equal(rows[1].readAt, null);
});

test("admin can read a support message and refresh the unread count", async () => {
  const messageId = messages[0].id;
  const response = await fetch(`${baseUrl}/support/messages/${messageId}/read`, {
    method: "POST",
    headers: { "x-fixture-user": "owner-2" },
  });
  assert.equal(response.status, 200);
  const result = await response.json() as { id: string; readAt: string };
  assert.equal(result.id, messageId);
  assert.ok(result.readAt);

  const count = await fetch(`${baseUrl}/support/unread-count`, {
    headers: { "x-fixture-user": "owner-1" },
  });
  assert.equal(count.status, 200);
  assert.deepEqual(await count.json(), { unreadCount: 1 });
});
