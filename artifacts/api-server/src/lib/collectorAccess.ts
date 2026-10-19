import type { Request } from "express";
import { clerkClient, getAuth } from "@clerk/express";

export function currentUserId(req: Request): string | null {
  const auth = getAuth(req);
  const claimUserId = auth?.sessionClaims?.userId;
  return (typeof claimUserId === "string" ? claimUserId : null) ?? auth?.userId ?? null;
}

export function isAdminEmail(email: string): boolean {
  const configured = process.env.POPCORN_ADMIN_EMAIL?.trim().toLowerCase();
  return !!configured && email.trim().toLowerCase() === configured;
}

export async function getAdminEmail(req: Request): Promise<string | null> {
  const id = currentUserId(req);
  if (!id || !process.env.POPCORN_ADMIN_EMAIL) return null;
  const user = await clerkClient.users.getUser(id);
  const email = user.primaryEmailAddress?.emailAddress;
  return email && isAdminEmail(email) ? email : null;
}
