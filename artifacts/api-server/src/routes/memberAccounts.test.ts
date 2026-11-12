import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { createServer } from "node:http";
import { after, mock, test } from "node:test";
import express, { type Request } from "express";
import { pool } from "@workspace/db";
import { GetOwnerMembersResponse, UpdateOwnerMemberResponse, GetMemberSignInHelpResponse } from "@workspace/api-zod";

const prefix = `member-controls-${randomUUID()}`;
const owner = `${prefix}-owner`, member = `${prefix}-member`, other = `${prefix}-other`;
const ownerEmail = `${prefix}-owner@example.com`;
process.env.POPCORN_ADMIN_EMAIL = ownerEmail;
let providerFailure = false, verified = true, staleOwnerEmail = false;
mock.module("@clerk/express", { namedExports: {
  getAuth: (req: Request) => ({ userId: req.get("x-test-user") ?? null }),
  clerkClient: { users: { getUser: async (id: string) => {
    if (providerFailure && id !== owner) throw new Error("Unavailable");
    return { passwordEnabled: true, primaryEmailAddress: {
      emailAddress: id === owner || (id === other && staleOwnerEmail) ? ownerEmail : `${id}@example.com`,
      verification: { status: verified ? "verified" : "unverified" },
    } };
  } } },
} });

const { default: router } = await import("./memberAccounts");
const { memberSuspension } = await import("../middlewares/memberSuspension");
const app = express();
app.use(express.json(), memberSuspension, router);
for (const path of ["/collectors/me", "/collectors/notifications/inbox", "/marketplace/orders", "/storage/private", "/membership/me"]) {
  app.get(path, (_req, res) => res.json({ accessible: true }));
}
app.get("/account-deletion/mine", (_req, res) => res.json({ accessible: true }));
const server = createServer(app);
server.listen(0, "127.0.0.1");
await once(server, "listening");
const address = server.address() as { port: number };
const base = `http://127.0.0.1:${address.port}`;
const headers = (id?: string) => ({ "Content-Type": "application/json", ...(id ? { "x-test-user": id } : {}) });
const roster = async () => {
  const res = await fetch(`${base}/collectors/admin/members`, { headers: headers(owner) });
  assert.equal(res.status, 200);
  return GetOwnerMembersResponse.parse(await res.json());
};
const patch = (id: string, data: object, actor = owner) => fetch(`${base}/collectors/admin/members/${id}`, {
  method: "PATCH", headers: headers(actor), body: JSON.stringify(data),
});
const input = (m: Awaited<ReturnType<typeof roster>>[number]) => ({
  name: m.name, phone: m.phone, memberType: m.memberType,
  suspended: m.suspended, suspensionReason: m.suspensionReason, version: m.version,
});

after(async () => {
  server.close(); await once(server, "close");
  await pool.query("DELETE FROM member_account_audit WHERE member_id=ANY($1::text[])", [[owner, member, other]]);
  await pool.query("DELETE FROM collector_profiles WHERE id=ANY($1::text[])", [[owner, member, other]]);
  await pool.end(); mock.restoreAll();
});

test("owner member-account controls and suspension enforce access without deleting history", async t => {
  for (const id of [owner, member, other]) await pool.query(
    `INSERT INTO collector_profiles(id,name,email,phone,member_type,group_confirmed,share_collection,show_contact)
     VALUES($1,'Fixture member',$2,'original-phone','Collector',true,false,false)`,
    [id, id === owner ? ownerEmail : `${id}@example.com`]);

  await t.test("roster and updates reject anonymous users and ordinary members", async () => {
    for (const [actor, status] of [[undefined, 401], [member, 403]] as const) {
      assert.equal((await fetch(`${base}/collectors/admin/members`, { headers: headers(actor) })).status, status);
    }
    assert.equal((await patch(member, {}, member)).status, 403);
  });
  await t.test("profile and account type edits persist without changing privacy or consent", async () => {
    const m = (await roster()).find(m => m.id === member)!;
    const response = await patch(member, { ...input(m), name: " Updated collector ", phone: "", memberType: "Disney Shopper" });
    assert.equal(response.status, 200);
    const saved = UpdateOwnerMemberResponse.parse(await response.json());
    assert.equal(saved.name, "Updated collector"); assert.equal(saved.phone, "");
    assert.equal(saved.memberType, "Disney Shopper"); assert.notEqual(saved.version, m.version);
    assert.equal((await roster()).find(m => m.id === member)?.name, "Updated collector");
    const { rows: [profile] } = await pool.query("SELECT share_collection,show_contact,group_confirmed FROM collector_profiles WHERE id=$1", [member]);
    assert.deepEqual(profile, { share_collection: false, show_contact: false, group_confirmed: true });
  });
  await t.test("member self-edits invalidate older owner drafts and forbid extra privilege fields", async () => {
    const m = (await roster()).find(m => m.id === member)!;
    await pool.query("UPDATE collector_profiles SET name='Member newer name' WHERE id=$1", [member]);
    assert.equal((await patch(member, { ...input(m), name: "Stale overwrite" })).status, 409);
    const latest = (await roster()).find(m => m.id === member)!;
    assert.equal(latest.name, "Member newer name");
    assert.equal((await patch(member, { ...input(latest), isAdmin: true })).status, 400);
    assert.equal((await patch(member, { ...input(latest), email: "unverified@example.com" })).status, 400);
  });
  await t.test("suspension requires a reason and protects self and fresh owner identity", async () => {
    const m = (await roster()).find(m => m.id === member)!;
    assert.equal((await patch(member, { ...input(m), suspended: true, suspensionReason: " " })).status, 400);
    const o = (await roster()).find(m => m.id === owner)!;
    assert.equal((await patch(owner, { ...input(o), suspended: true, suspensionReason: "test" })).status, 403);
    const stale = (await roster()).find(m => m.id === other)!;
    staleOwnerEmail = true;
    assert.equal((await patch(other, { ...input(stale), suspended: true, suspensionReason: "test" })).status, 403);
    staleOwnerEmail = false;
    providerFailure = true;
    assert.equal((await patch(member, { ...input(m), suspended: true, suspensionReason: "test" })).status, 503);
    providerFailure = false;
  });
  await t.test("suspension blocks existing sessions on every member API, not deletion requests", async () => {
    const m = (await roster()).find(m => m.id === member)!;
    assert.equal((await patch(member, { ...input(m), suspended: true, suspensionReason: "Owner review" })).status, 200);
    for (const path of ["/collectors/me", "/collectors/notifications/inbox", "/marketplace/orders", "/storage/private", "/membership/me"]) {
      const res = await fetch(`${base}${path}`, { headers: headers(member) });
      assert.equal(res.status, 403, path);
      assert.equal(((await res.json()) as { code: string }).code, "ACCOUNT_SUSPENDED");
    }
    assert.equal((await fetch(`${base}/account-deletion/mine`, { headers: headers(member) })).status, 200);
    assert.equal((await fetch(`${base}/collectors/me`, { headers: headers(other) })).status, 200);
  });
  await t.test("restore reopens access without recreating the member and retains an audit", async () => {
    const m = (await roster()).find(m => m.id === member)!;
    assert.equal(m.suspended, true);
    assert.equal((await patch(member, { ...input(m), suspended: false, suspensionReason: "" })).status, 200);
    assert.equal((await fetch(`${base}/collectors/me`, { headers: headers(member) })).status, 200);
    const latest = (await roster()).find(m => m.id === member)!;
    assert.equal(latest.joinedAt, m.joinedAt);
    const { rows } = await pool.query("SELECT actor_id,changes FROM member_account_audit WHERE member_id=$1 ORDER BY id", [member]);
    assert.equal(rows.length, 3); assert.ok(rows.every(row => row.actor_id === owner));
    assert.equal(rows[1].changes.suspended, true); assert.equal(rows[2].changes.suspended, false);
  });
  await t.test("sign-in help uses fresh verified provider email without exposing or changing passwords", async () => {
    const path = `${base}/collectors/admin/members/${member}/sign-in-help`;
    assert.equal((await fetch(path, { headers: headers(other) })).status, 403);
    const res = await fetch(path, { headers: headers(owner) });
    assert.equal(res.status, 200); assert.equal(res.headers.get("cache-control"), "private, no-store");
    const raw = await res.json() as Record<string, unknown>;
    const data = GetMemberSignInHelpResponse.parse(raw);
    assert.equal(data.email, `${member}@example.com`); assert.equal(data.passwordEnabled, true);
    assert.match(data.instructions, /Forgot password/); assert.equal(raw.password, undefined);
    verified = false;
    assert.equal((await fetch(path, { headers: headers(owner) })).status, 409);
    verified = true; providerFailure = true;
    assert.equal((await fetch(path, { headers: headers(owner) })).status, 503);
    providerFailure = false;
  });
  await t.test("email sync only accepts the signed-in member's verified provider email", async () => {
    const sync = (actor?: string) => fetch(`${base}/collectors/me/sign-in-email`, {
      method: "POST", headers: headers(actor), body: JSON.stringify({ id: other, email: "attacker@example.com" }),
    });
    assert.equal((await sync()).status, 401);
    assert.equal((await sync(member)).status, 200);
    const { rows: [row] } = await pool.query("SELECT email FROM collector_profiles WHERE id=$1", [member]);
    assert.equal(row.email, `${member}@example.com`);
    verified = false;
    assert.equal((await sync(member)).status, 400);
    verified = true;
  });
});
