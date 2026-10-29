import type { Request } from "express";
import { clerkClient, getAuth } from "@clerk/express";
import { createHash } from "node:crypto";
import additionalOwnerAccounts from "../data/additionalOwnerAccounts.json";

export function currentUserId(req: Request): string | null {
  const auth = getAuth(req);
  const claimUserId = auth?.sessionClaims?.userId;
  return (typeof claimUserId === "string" ? claimUserId : null) ?? auth?.userId ?? null;
}

export function isAdminEmail(email: string): boolean {
  const configured = process.env.POPCORN_ADMIN_EMAIL?.trim().toLowerCase();
  const normalized = email.trim().toLowerCase();
  if (!normalized) return false;
  // One configured primary owner, plus the owner's explicitly approved
  // second account. Lifetime membership alone never grants dashboard access.
  return (!!configured && normalized === configured) ||
    additionalOwnerAccounts.includes(createHash("sha256").update(normalized).digest("hex"));
}

export async function getAdminEmail(req: Request): Promise<string | null> {
  const id = currentUserId(req);
  if (!id) return null;
  const user = await clerkClient.users.getUser(id);
  const email = user.primaryEmailAddress?.emailAddress;
  return email && isAdminEmail(email) ? email : null;
}
