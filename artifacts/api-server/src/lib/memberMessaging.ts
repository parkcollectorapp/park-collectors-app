import { randomUUID } from "node:crypto";
import { enqueueMessageNotification } from "./memberNotifications";
import type { PoolClient } from "@workspace/db";

export class ChatError extends Error {
  constructor(message: string, public status = 400) { super(message); }
}

const conversationSql = `
 SELECT c.id,jsonb_build_object('id',p.id,'name',p.name,'freeYearMember',coalesce(p.free_access_until > now(),false)) AS member,
 (SELECT body FROM member_messages m WHERE m.conversation_id=c.id ORDER BY id DESC LIMIT 1) AS "lastMessage",
 (SELECT count(*)::int FROM member_messages m WHERE m.conversation_id=c.id AND m.sender_id<>$1
   AND m.id>CASE WHEN c.member_one=$1 THEN c.read_one ELSE c.read_two END) AS "unreadCount",
 EXISTS(SELECT 1 FROM member_blocks b WHERE b.blocker_id=$1 AND b.blocked_id=p.id) AS "blockedByMe",
 EXISTS(SELECT 1 FROM member_blocks b WHERE b.blocker_id=p.id AND b.blocked_id=$1) AS "blockedByThem",
 c.updated_at AS "updatedAt"
 FROM member_conversations c
 JOIN collector_profiles p ON p.id=CASE WHEN c.member_one=$1 THEN c.member_two ELSE c.member_one END
 WHERE $1 IN(c.member_one,c.member_two) AND ($2::text IS NULL OR c.id=$2)
 ORDER BY c.updated_at DESC,c.id`;
const messageColumns = `id,sender_id AS "senderId",body,created_at AS "createdAt"`;

export class MemberMessaging {
  constructor(private client: Pick<PoolClient, "query">) {}

  async list(viewer: string, id: string | null = null) {
    return (await this.client.query(conversationSql, [viewer, id])).rows;
  }
  async conversation(viewer: string, id: string) {
    const [row] = await this.list(viewer, id);
    if (!row) throw new ChatError("Conversation not found.", 404);
    return row;
  }
  private async transaction<T>(work: () => Promise<T>) {
    await this.client.query("BEGIN");
    try {
      const result = await work();
      await this.client.query("COMMIT");
      return result;
    } catch (error) {
      await this.client.query("ROLLBACK");
      throw error;
    }
  }
  private async pairLock(a: string, b: string) {
    await this.client.query("SELECT pg_advisory_xact_lock(hashtextextended($1,0))",
      [`chat:${JSON.stringify([a,b].sort())}`]);
  }
  private async checkUnblocked(a: string, b: string) {
    const { rows } = await this.client.query(`SELECT 1 FROM member_blocks
      WHERE (blocker_id=$1 AND blocked_id=$2) OR (blocker_id=$2 AND blocked_id=$1) LIMIT 1`, [a,b]);
    if (rows.length) throw new ChatError("Messaging is blocked between these members.", 403);
  }
  async start(viewer: string, peer: string) {
    if (viewer === peer) throw new ChatError("Choose another member.");
    return this.transaction(async () => {
      await this.pairLock(viewer, peer);
      await this.checkUnblocked(viewer, peer);
      const [one,two] = [viewer,peer].sort();
      const { rows: [row] } = await this.client.query(`INSERT INTO member_conversations(id,member_one,member_two)
        VALUES($1,$2,$3) ON CONFLICT(member_one,member_two) DO UPDATE SET id=member_conversations.id RETURNING id`,
      [randomUUID(),one,two]);
      return this.conversation(viewer, row.id);
    });
  }
  async thread(viewer: string, id: string, before?: number) {
    const conversation = await this.conversation(viewer,id);
    const { rows } = await this.client.query(`SELECT ${messageColumns} FROM member_messages
      WHERE conversation_id=$1 AND ($2::int IS NULL OR id<$2) ORDER BY id DESC LIMIT 51`, [id,before ?? null]);
    return { conversation, messages: rows.slice(0,50).reverse(), hasMore: rows.length > 50 };
  }
  async send(viewer: string, id: string, body: string, nonce: string) {
    if (!body.trim() || body.length > 4000 || body.includes("\0") || nonce.includes("\0")) throw new ChatError("Enter a message of 1–4,000 characters.");
    const conversation = await this.conversation(viewer,id);
    return this.transaction(async () => {
      await this.client.query("SELECT pg_advisory_xact_lock(hashtextextended($1,0))",[`chat-send:${viewer}`]);
      // Block and send share a lock: no send can slip past a committed block.
      await this.pairLock(viewer,conversation.member.id);
      await this.checkUnblocked(viewer,conversation.member.id);
      const existing = await this.client.query(`SELECT ${messageColumns} FROM member_messages
        WHERE conversation_id=$1 AND sender_id=$2 AND client_nonce=$3`,[id,viewer,nonce]);
      if (existing.rows[0]) return existing.rows[0];
      const { rows:[rate] } = await this.client.query(`SELECT count(*)::int AS count FROM member_messages
        WHERE sender_id=$1 AND created_at>now()-interval '1 minute'`,[viewer]);
      if (rate.count >= 30) throw new ChatError("Please wait a moment before sending more messages.",429);
      const {rows:[message]} = await this.client.query(`INSERT INTO member_messages(conversation_id,sender_id,body,client_nonce)
        VALUES($1,$2,$3,$4) RETURNING ${messageColumns}`, [id,viewer,body,nonce]);
      await this.client.query("UPDATE member_conversations SET updated_at=now() WHERE id=$1",[id]);
      await enqueueMessageNotification(this.client,conversation.member.id,message.id,id);
      return message;
    });
  }
  async read(viewer: string, id: string, through: number) {
    if (!Number.isInteger(through) || through<1 || through>2147483647) throw new ChatError("Choose a valid message.");
    await this.conversation(viewer,id);
    // Only acknowledge a message actually belonging to this thread, never an
    // unbounded future ID which would swallow unread messages arriving later.
    await this.client.query(`UPDATE member_conversations c
      SET read_one=CASE WHEN member_one=$1 THEN GREATEST(read_one,$3) ELSE read_one END,
          read_two=CASE WHEN member_two=$1 THEN GREATEST(read_two,$3) ELSE read_two END
      WHERE c.id=$2 AND $1 IN(c.member_one,c.member_two)
        AND EXISTS(SELECT 1 FROM member_messages m WHERE m.conversation_id=c.id AND m.id=$3)`,
    [viewer,id,through]);
  }
  async block(viewer: string, peer: string, blocked: boolean) {
    if (viewer === peer) throw new ChatError("You cannot block yourself.");
    return this.transaction(async () => {
      await this.pairLock(viewer,peer);
      if (blocked) await this.client.query(`INSERT INTO member_blocks(blocker_id,blocked_id) VALUES($1,$2)
        ON CONFLICT DO NOTHING`, [viewer,peer]);
      else await this.client.query("DELETE FROM member_blocks WHERE blocker_id=$1 AND blocked_id=$2",[viewer,peer]);
    });
  }
  async report(viewer: string, id: string, reason: string) {
    await this.conversation(viewer,id);
    if (!reason.trim() || reason.length>1000 || reason.includes("\0")) throw new ChatError("Please describe the problem (up to 1,000 characters).");
    await this.transaction(async()=>{
      await this.client.query("SELECT pg_advisory_xact_lock(hashtextextended($1,0))",[`chat-report:${viewer}`]);
      const {rows:[rate]} = await this.client.query(`SELECT count(*)::int AS count FROM member_chat_reports
        WHERE reporter_id=$1 AND created_at>now()-interval '1 day'`,[viewer]);
      if (rate.count>=5) throw new ChatError("Your reports are saved. Please wait before submitting more.",429);
      await this.client.query(`INSERT INTO member_chat_reports(conversation_id,reporter_id,reason) VALUES($1,$2,$3)`,[id,viewer,reason]);
    });
  }
  async reports() {
    const {rows} = await this.client.query(`SELECT r.id,r.conversation_id AS "conversationId",
      p.name AS "reporterName",p1.name AS "memberOneName",p2.name AS "memberTwoName",
      r.reason,r.created_at AS "createdAt"
      FROM member_chat_reports r JOIN collector_profiles p ON p.id=r.reporter_id
      JOIN member_conversations c ON c.id=r.conversation_id
      JOIN collector_profiles p1 ON p1.id=c.member_one JOIN collector_profiles p2 ON p2.id=c.member_two
      ORDER BY r.created_at DESC LIMIT 100`);
    return Promise.all(rows.map(async row => ({...row,messages:(await this.client.query(
      `SELECT m.id,m.sender_id AS "senderId",p.name AS "senderName",m.body,m.created_at AS "createdAt"
        FROM member_messages m JOIN collector_profiles p ON p.id=m.sender_id
        WHERE m.conversation_id=$1 ORDER BY m.id DESC LIMIT 50`,
      [row.conversationId])).rows.reverse()})));
  }
}
