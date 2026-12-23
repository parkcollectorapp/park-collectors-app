import { createHash, randomUUID } from "node:crypto";
import { Router, type Request, type Response } from "express";
import { pool } from "@workspace/db";
import {
  GetAdminSupportMessagesResponse,
  GetSupportUnreadCountResponse,
  MarkAdminSupportMessageReadParams,
  MarkAdminSupportMessageReadResponse,
  SubmitSupportMessageBody,
  SubmitSupportMessageResponse,
} from "@workspace/api-zod";
import { currentUserId, getAdminEmail, isAdminEmail } from "../lib/collectorAccess";
import { appEmailSender } from "../lib/emailSender";
import { logger } from "../lib/logger";
import { proxyResend } from "../lib/resendTransport";
import { notificationPayload } from "../lib/notificationPresentation";

const router = Router();

type AdminProfile = { id: string; email: string };

async function requireAdmin(req: Request, res: Response): Promise<string | null> {
  res.setHeader("Cache-Control", "private, no-store");
  if (!currentUserId(req)) {
    res.status(401).json({ error: "Sign in is required." });
    return null;
  }
  const email = await getAdminEmail(req);
  if (!email) {
    res.status(403).json({ error: "Owner access is required." });
    return null;
  }
  return email;
}

function iso(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

async function sendSupportEmail(
  adminEmail: string,
  senderName: string,
  senderEmail: string,
  subject: string | null,
  message: string,
  messageId: string,
): Promise<void> {
  const from = appEmailSender();
  if (!from) throw new Error("Support email sender is not configured.");
  const response = await proxyResend("/emails", {
    method: "POST",
    headers: {
      "Idempotency-Key": `support-${messageId}-${createHash("sha256").update(adminEmail.toLowerCase()).digest("hex").slice(0, 16)}`,
    },
    body: {
      from,
      to: adminEmail,
      reply_to: senderEmail,
      subject: `New support message from ${senderName}`,
      text: [
        subject ? `Subject: ${subject}` : "",
        `From: ${senderName}`,
        `Email: ${senderEmail}`,
        "",
        message,
      ].filter((line, index) => line || index === 0).join("\n"),
    },
  });
  if (!response.ok) throw new Error(`Resend rejected support email (HTTP ${response.status}).`);
  const result = await response.json() as { id?: string };
  if (!result.id) throw new Error("Resend did not confirm the support email.");
}

router.post("/support/messages", async (req, res): Promise<void> => {
  res.setHeader("Cache-Control", "private, no-store");
  const senderId = currentUserId(req);
  if (!senderId) {
    res.status(401).json({ error: "Sign in is required." });
    return;
  }

  const parsed = SubmitSupportMessageBody.safeParse(req.body);
  if (!parsed.success || !parsed.data.message.trim()) {
    res.status(400).json({ error: parsed.success ? "Enter a message." : parsed.error.message });
    return;
  }

  try {
    const { rows: [sender] } = await pool.query<{ id: string; name: string; email: string }>(
      "SELECT id,name,email FROM collector_profiles WHERE id=$1",
      [senderId],
    );
    if (!sender) {
      res.status(403).json({ error: "Complete your collector profile first." });
      return;
    }

    const messageId = randomUUID();
    const subject = parsed.data.subject?.trim() || null;
    const message = parsed.data.message.trim();
    await pool.query(
      `INSERT INTO support_messages
        (id,sender_profile_id,sender_name,sender_email,subject,message)
       VALUES($1,$2,$3,$4,$5,$6)`,
      [messageId, sender.id, sender.name, sender.email, subject, message],
    );

    // Support is durably saved before any best-effort notifications or email.
    try {
      const { rows } = await pool.query<AdminProfile>("SELECT id,email FROM collector_profiles");
      const admins = rows.filter(profile => isAdminEmail(profile.email));
      if (admins.length === 0) {
        req.log?.warn("Support message saved, but no owner profiles were found for notifications");
      }
      for (const admin of admins) {
        const eventId = `support-message:${messageId}:${admin.id}`;
        try {
          await pool.query(
            `INSERT INTO member_notification_events(id,member_id,kind,source_id,email_status)
             VALUES($1,$2,'support_message',$3,'skipped') ON CONFLICT(id) DO NOTHING`,
            [eventId, admin.id, messageId],
          );
        } catch (error) {
          req.log?.warn({ err: error, adminId: admin.id }, "Could not create support inbox notification");
        }
        try {
          await sendSupportEmail(admin.email, sender.name, sender.email, subject, message, messageId);
        } catch (error) {
          req.log?.warn({ err: error, adminId: admin.id }, "Support email delivery failed after message was saved");
        }
      }
    } catch (error) {
      req.log?.warn({ err: error }, "Support message saved, but owner notifications could not be prepared");
    }

    res.status(201).json(SubmitSupportMessageResponse.parse({ id: messageId, success: true }));
  } catch (error) {
    req.log?.error({ err: error }, "Could not save support message");
    res.status(500).json({ error: "Support message could not be saved." });
  }
});

router.get("/support/messages", async (req, res): Promise<void> => {
  try {
    if (!await requireAdmin(req, res)) return;
    const { rows } = await pool.query<{
      id: string;
      sender_name: string;
      sender_email: string;
      subject: string | null;
      message: string;
      created_at: Date | string;
      read_at: Date | string | null;
    }>(`SELECT id,sender_name,sender_email,subject,message,created_at,read_at
        FROM support_messages ORDER BY created_at DESC,id DESC`);
    const items = rows.map(row => ({
      id: row.id,
      senderName: row.sender_name,
      senderEmail: row.sender_email,
      subject: row.subject,
      message: row.message,
      createdAt: iso(row.created_at),
      readAt: row.read_at === null ? null : iso(row.read_at),
      isRead: row.read_at !== null,
    }));
    res.json(GetAdminSupportMessagesResponse.parse(items));
  } catch (error) {
    req.log?.error({ err: error }, "Could not load support inbox");
    res.status(500).json({ error: "Support inbox could not be loaded." });
  }
});

router.get("/support/unread-count", async (req, res): Promise<void> => {
  try {
    if (!await requireAdmin(req, res)) return;
    const { rows: [result] } = await pool.query<{ unread_count: number }>(
      "SELECT count(*)::int AS unread_count FROM support_messages WHERE read_at IS NULL",
    );
    res.json(GetSupportUnreadCountResponse.parse({ unreadCount: Number(result?.unread_count ?? 0) }));
  } catch (error) {
    req.log?.error({ err: error }, "Could not load support unread count");
    res.status(500).json({ error: "Support unread count could not be loaded." });
  }
});

router.post("/support/messages/:id/read", async (req, res): Promise<void> => {
  try {
    if (!await requireAdmin(req, res)) return;
    const params = MarkAdminSupportMessageReadParams.safeParse(req.params);
    if (!params.success) {
      res.status(400).json({ error: "Choose a valid support message." });
      return;
    }
    const { rows: [message] } = await pool.query<{ id: string; read_at: Date | string }>(
      `UPDATE support_messages SET read_at=COALESCE(read_at,now())
       WHERE id=$1 RETURNING id,read_at`,
      [params.data.id],
    );
    if (!message) {
      res.status(404).json({ error: "Support message not found." });
      return;
    }
    res.json(MarkAdminSupportMessageReadResponse.parse({
      id: message.id,
      readAt: iso(message.read_at),
    }));
  } catch (error) {
    req.log?.error({ err: error }, "Could not mark support message read");
    res.status(500).json({ error: "Support message read status could not be saved." });
  }
});

export default router;
