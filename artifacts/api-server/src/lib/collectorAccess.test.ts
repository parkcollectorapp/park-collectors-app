import assert from "node:assert/strict";
import { after, mock, test } from "node:test";
import type { Request } from "express";

const accounts: Record<string, string | null> = {
  owner: "herewegotravel23@gmail.com",
  secondOwner: "sammywhite83@gmail.com",
  formerAccount: "jeremybratcher15@gmail.com",
  member: "member@example.invalid",
  noEmail: null,
};
mock.module("@clerk/express", { namedExports: {
  getAuth: (req: Request) => ({ userId: req.get("x-fixture-user") ?? null }),
  clerkClient: { users: { getUser: async (id: string) => ({
    primaryEmailAddress: accounts[id] ? { emailAddress: accounts[id] } : null,
  }) } },
} });
after(() => mock.restoreAll());

test("only the primary owner and the explicitly approved second owner receive dashboard access", async () => {
  const { isAdminEmail, getAdminEmail } = await import("./collectorAccess");
  const previous = process.env.POPCORN_ADMIN_EMAIL;
  process.env.POPCORN_ADMIN_EMAIL = accounts.owner!;
  const request = (id?: string) => ({
    get: (name: string) => name === "x-fixture-user" ? id : undefined,
  }) as unknown as Request;
  try {
    for (const id of ["owner", "secondOwner"]) {
      assert.equal(isAdminEmail(`  ${accounts[id]!.toUpperCase()} `), true);
      assert.equal(await getAdminEmail(request(id)), accounts[id]);
    }
    for (const id of ["formerAccount", "member", "noEmail"]) {
      assert.equal(isAdminEmail(accounts[id] ?? ""), false);
      assert.equal(await getAdminEmail(request(id)), null);
    }
    assert.equal(isAdminEmail("Mitch"), false, "matching a display name must never grant access");
    assert.equal(await getAdminEmail(request()), null);
    delete process.env.POPCORN_ADMIN_EMAIL;
    assert.equal(await getAdminEmail(request("secondOwner")), accounts.secondOwner);
    assert.equal(await getAdminEmail(request("member")), null);
  } finally {
    if (previous === undefined) delete process.env.POPCORN_ADMIN_EMAIL;
    else process.env.POPCORN_ADMIN_EMAIL = previous;
  }
});
