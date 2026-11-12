import { Router, type IRouter } from "express";
import { clerkClient } from "@clerk/express";
import { pool } from "@workspace/db";
import {
  GetOwnerMembersResponse, UpdateOwnerMemberBody, UpdateOwnerMemberParams,
  UpdateOwnerMemberResponse, GetMemberSignInHelpParams, GetMemberSignInHelpResponse,
  SyncMySignInEmailResponse,
} from "@workspace/api-zod";
import { currentUserId, getAdminEmail, isAdminEmail } from "../lib/collectorAccess";
import { memberAccountSelect, ownerMember, type MemberAccountRow } from "../lib/memberAccounts";

const router: IRouter = Router();
router.post("/collectors/me/sign-in-email", async (req, res): Promise<void> => {
  res.setHeader("Cache-Control", "private, no-store");
  const id = currentUserId(req);
  if (!id) { res.status(401).json({ error: "Sign in is required." }); return; }
  try {
    // No email or target account is accepted from the browser.
    const user = await clerkClient.users.getUser(id);
    const primary = user.primaryEmailAddress;
    if (!primary || primary.verification?.status !== "verified") {
      res.status(400).json({ error: "Verify your primary sign-in email first." }); return;
    }
    const updated = await pool.query("UPDATE collector_profiles SET email=$2 WHERE id=$1 RETURNING id",
      [id, primary.emailAddress]);
    if (!updated.rowCount) { res.status(404).json({ error: "Member profile not found." }); return; }
    res.json(SyncMySignInEmailResponse.parse({ email: primary.emailAddress }));
  } catch (error) {
    if ((error as { code?: string }).code === "23505") {
      res.status(409).json({ error: "This sign-in email is associated with another member profile. Contact the owner; no profiles were merged." }); return;
    }
    res.status(503).json({ error: "Your sign-in email could not be synchronized. Try again." });
  }
});
router.use("/collectors/admin/members", async (req, res, next) => {
  if (res.headersSent) return;
  res.setHeader("Cache-Control", "private, no-store");
  if (!await getAdminEmail(req)) {
    res.status(currentUserId(req) ? 403 : 401).json({ error: "Owner access is required." }); return;
  }
  next();
});

router.get("/collectors/admin/members", async (_req, res): Promise<void> => {
  const { rows } = await pool.query<MemberAccountRow>(`${memberAccountSelect} ORDER BY p.joined_at DESC,p.id`);
  res.json(GetOwnerMembersResponse.parse(rows.map(ownerMember)));
});

router.patch("/collectors/admin/members/:id", async (req, res): Promise<void> => {
  const params = UpdateOwnerMemberParams.safeParse(req.params);
  // Refuse privilege, credentials, consent, privacy and payment fields explicitly.
  const body = UpdateOwnerMemberBody.strict().safeParse(req.body);
  if (!params.success || !body.success || !body.data.name.trim()) {
    res.status(400).json({ error: "Enter a name and valid member account changes." }); return;
  }
  const input = { ...body.data, name: body.data.name.trim(), phone: body.data.phone.trim(),
    suspensionReason: body.data.suspensionReason.trim() };
  if (input.suspended && !input.suspensionReason) {
    res.status(400).json({ error: "A suspension reason is required." }); return;
  }
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    // Serializes owner changes with profile self-edits without locking unrelated members.
    const target = await client.query("SELECT id FROM collector_profiles WHERE id=$1 FOR UPDATE", [params.data.id]);
    if (!target.rowCount) { await client.query("ROLLBACK"); res.status(404).json({ error: "Member not found." }); return; }
    const { rows: [row] } = await client.query<MemberAccountRow>(`${memberAccountSelect} WHERE p.id=$1`, [params.data.id]);
    const current = ownerMember(row);
    if (current.version !== input.version) {
      await client.query("ROLLBACK");
      res.status(409).json({ error: "This account changed since you opened it. Reload the member and review the latest details." }); return;
    }
    if (input.suspended) {
      let protectedOwner = current.isAdmin || params.data.id === currentUserId(req);
      if (!protectedOwner) {
        // A stale profile email must never allow suspending an approved owner.
        try {
          const user = await clerkClient.users.getUser(params.data.id);
          protectedOwner = isAdminEmail(user.primaryEmailAddress?.emailAddress ?? "");
        } catch {
          await client.query("ROLLBACK");
          res.status(503).json({ error: "Could not verify this account's owner protection. No changes were saved." }); return;
        }
      }
      if (protectedOwner) {
        await client.query("ROLLBACK");
        res.status(403).json({ error: "Owner accounts and your own account cannot be suspended." }); return;
      }
    }
    await client.query("UPDATE collector_profiles SET name=$2,phone=$3,member_type=$4 WHERE id=$1",
      [params.data.id, input.name, input.phone, input.memberType]);
    await client.query(`INSERT INTO member_account_controls(member_id,suspended_at,suspension_reason,updated_by)
      VALUES($1,CASE WHEN $2 THEN now() ELSE NULL END,$3,$4)
      ON CONFLICT(member_id) DO UPDATE SET
        suspended_at=CASE WHEN $2 THEN COALESCE(member_account_controls.suspended_at,now()) ELSE NULL END,
        suspension_reason=$3,updated_at=now(),updated_by=$4`,
    [params.data.id, input.suspended, input.suspended ? input.suspensionReason : "", currentUserId(req)]);
    const fields = (["name", "phone", "memberType", "suspended", "suspensionReason"] as const)
      .filter(key => current[key] !== (key === "suspensionReason" && !input.suspended ? "" : input[key]));
    if (fields.length) await client.query(
      "INSERT INTO member_account_audit(member_id,actor_id,changes) VALUES($1,$2,$3::jsonb)",
      [params.data.id, currentUserId(req), JSON.stringify({ fields, suspended: input.suspended })]);
    const updated = await client.query<MemberAccountRow>(`${memberAccountSelect} WHERE p.id=$1`, [params.data.id]);
    const response = UpdateOwnerMemberResponse.parse(ownerMember(updated.rows[0]));
    await client.query("COMMIT");
    res.json(response);
  } catch (error) {
    await client.query("ROLLBACK");
    req.log?.error({ operation: "update_member_account" }, "Member account changes could not be saved");
    res.status(503).json({ error: "The account could not be updated. Reload and try again." });
  } finally { client.release(); }
});

router.get("/collectors/admin/members/:id/sign-in-help", async (req, res): Promise<void> => {
  const params = GetMemberSignInHelpParams.safeParse(req.params);
  if (!params.success) { res.status(400).json({ error: "Invalid member." }); return; }
  const member = await pool.query("SELECT id FROM collector_profiles WHERE id=$1", [params.data.id]);
  if (!member.rowCount) { res.status(404).json({ error: "Member not found." }); return; }
  try {
    const user = await clerkClient.users.getUser(params.data.id);
    const primary = user.primaryEmailAddress;
    if (!primary || primary.verification?.status !== "verified") {
      res.status(409).json({ error: "No verified primary sign-in email is available. The member must verify their email through sign-in support." }); return;
    }
    res.json(GetMemberSignInHelpResponse.parse({
      email: primary.emailAddress, passwordEnabled: user.passwordEnabled,
      instructions: user.passwordEnabled
        ? "Open the app's Sign in page, enter your sign-in email, then choose Forgot password and complete the emailed verification. To change your sign-in email, sign in and open Account → Sign-in & security, add and verify the new email, then make it primary. Never send anyone your password or verification code."
        : "Open the app's Sign in page and use the same Google or other sign-in provider you used to join. Manage that provider's password through the provider. To change your app sign-in email, sign in and open Account → Sign-in & security and complete email verification. Never send anyone your password or verification code.",
    }));
  } catch {
    res.status(503).json({ error: "Sign-in information could not be loaded. No credentials were changed." });
  }
});

export default router;
