import assert from "node:assert/strict";
import { test } from "node:test";
import type { PoolClient } from "@workspace/db";
import { ensureReferralCode, generateReferralCode, recordReferralAttribution } from "./referrals";

test("referral codes use a readable first-name prefix and short unambiguous suffix", () => {
  assert.match(generateReferralCode("  Jeremy Bratcher ", "4K7Q"), /^JEREMY-[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{4}$/);
  assert.equal(generateReferralCode("Élodie O'Neil", "ABCD"), "ELODIE-ABCD");
  assert.equal(generateReferralCode("   ", "2345"), "MEMBER-2345");
});

test("random referral codes remain unique across generated members", () => {
  const codes = Array.from({ length: 200 }, (_, index) => generateReferralCode(`Collector ${index}`));
  assert.equal(new Set(codes).size, codes.length);
});

test("code allocation retries a unique-code collision and preserves existing member codes", async () => {
  const codes = new Map<string, string>([["another-member", "ALEX-2222"]]);
  const attempted: string[] = [];
  const client = {
    async query(query: string, values: unknown[] = []) {
      if (query.startsWith("SELECT code FROM referral_codes")) {
        const code = codes.get(String(values[0]));
        return { rows: code ? [{ code }] : [], rowCount: code ? 1 : 0 };
      }
      if (query.includes("INSERT INTO referral_codes")) {
        const [memberId, code] = values.map(String);
        attempted.push(code);
        if ([...codes.values()].includes(code)) {
          return { rows: [], rowCount: 0 };
        }
        codes.set(memberId, code);
        return { rows: [{ code }], rowCount: 1 };
      }
      throw new Error(`Unexpected referral query: ${query}`);
    },
  } as unknown as PoolClient;
  const generated = ["ALEX-2222", "ALEX-3333"];
  const code = await ensureReferralCode(client, "new-member", "Alex Collector", () => generated.shift()!);
  assert.equal(code, "ALEX-3333");
  assert.deepEqual(attempted, ["ALEX-2222", "ALEX-3333"]);
  assert.equal(await ensureReferralCode(client, "new-member", "Changed Name", () => "CHANGED-5555"), code);
  assert.equal(codes.size, 2);
});

test("referral attribution failures roll back only the attribution savepoint", async () => {
  const statements: string[] = [];
  const client = {
    async query(query: string) {
      statements.push(query);
      if (query.includes("SELECT member_id FROM referral_codes")) {
        return { rows: [{ member_id: "referrer" }], rowCount: 1 };
      }
      if (query.includes("INSERT INTO member_referrals")) {
        throw new Error("simulated attribution database error");
      }
      return { rows: [], rowCount: 0 };
    },
  } as unknown as PoolClient;
  await assert.doesNotReject(() => recordReferralAttribution(client, "referred", "person@example.invalid", "ALEX-1234"));
  assert.ok(statements.includes("SAVEPOINT referral_attribution"));
  assert.ok(statements.includes("ROLLBACK TO SAVEPOINT referral_attribution"));
  assert.ok(statements.includes("RELEASE SAVEPOINT referral_attribution"));
});
