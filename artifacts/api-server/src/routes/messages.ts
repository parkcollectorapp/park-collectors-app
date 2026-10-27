import { Router, type Request, type Response, type NextFunction } from "express";
import { pool } from "@workspace/db";
import { currentUserId, isAdminEmail } from "../lib/collectorAccess";
import { getMembership } from "../lib/membershipAccess";
import { MemberMessaging, ChatError } from "../lib/memberMessaging";
import {
  StartChatConversationBody, SendChatMessageBody, MarkChatReadBody,
  SetChatBlockBody, ReportChatConversationBody, LoadChatHistoryBody,
} from "@workspace/api-zod";

const router=Router();
// Mounted under /api, behind the existing membershipAccess middleware:
// logged-out, incomplete-profile, pending and lapsed memberships are denied.
router.use("/collectors/messages", (req,res,next) => {
  res.setHeader("Cache-Control","private, no-store");
  if (!currentUserId(req)) { res.status(401).json({error:"Sign in is required."}); return; }
  next();
});
function route(work:(req:Request,res:Response,chat:MemberMessaging,viewer:string)=>Promise<void>) {
  return async(req:Request,res:Response,next:NextFunction) => {
    const client=await pool.connect();
    try { await work(req,res,new MemberMessaging(client),currentUserId(req)!); }
    catch(error) {
      if(error instanceof ChatError) res.status(error.status).json({error:error.message});
      else next(error);
    } finally { client.release(); }
  };
}
async function eligibleMember(id:string) {
  const {rows:[profile]}=await pool.query("SELECT id FROM collector_profiles WHERE id=$1 AND group_confirmed=true",[id]);
  return !!profile && !!(await getMembership(id))?.hasAccess;
}
const idOf=(req:Request)=>String(req.params.id);
router.get("/collectors/messages/members",route(async(req,res,_chat,viewer)=>{
  const q=typeof req.query.q==="string"?req.query.q:"";
  if(q.length>100 || q.includes("\0")) throw new ChatError("Enter a valid member name.");
  const {rows}=await pool.query(`SELECT id,name,coalesce(free_access_until > now(),false) AS "freeYearMember" FROM collector_profiles
    WHERE id<>$1 AND group_confirmed=true AND name ILIKE '%'||$2||'%' ORDER BY name,id LIMIT 50`,[viewer,q]);
  const checks=await Promise.all(rows.map(row=>eligibleMember(row.id)));
  res.json(rows.filter((_row,index)=>checks[index]));
}));
router.get("/collectors/messages/conversations",route(async(_req,res,chat,viewer)=>{
  res.json(await chat.list(viewer));
}));
router.post("/collectors/messages/conversations",route(async(req,res,chat,viewer)=>{
  const parsed=StartChatConversationBody.safeParse(req.body);
  if(!parsed.success) throw new ChatError("Choose a member.");
  if(!await eligibleMember(parsed.data.memberId)) throw new ChatError("This member is not currently available for chat.",403);
  res.json(await chat.start(viewer,parsed.data.memberId));
}));
router.get("/collectors/messages/conversations/:id",route(async(req,res,chat,viewer)=>{
  res.json(await chat.thread(viewer,idOf(req)));
}));
router.post("/collectors/messages/conversations/:id/history",route(async(req,res,chat,viewer)=>{
  const parsed=LoadChatHistoryBody.safeParse(req.body);
  if(!parsed.success || parsed.data.before>2147483647) throw new ChatError("Choose a valid history page.");
  res.json(await chat.thread(viewer,idOf(req),parsed.data.before));
}));
router.post("/collectors/messages/conversations/:id/messages",route(async(req,res,chat,viewer)=>{
  const parsed=SendChatMessageBody.safeParse(req.body);
  if(!parsed.success) throw new ChatError("Enter a message of 1–4,000 characters.");
  const conversation=await chat.conversation(viewer,idOf(req));
  if(!await eligibleMember(conversation.member.id)) throw new ChatError("This member is not currently available for chat.",403);
  res.status(201).json(await chat.send(viewer,idOf(req),parsed.data.body,parsed.data.clientNonce));
}));
router.post("/collectors/messages/conversations/:id/read",route(async(req,res,chat,viewer)=>{
  const parsed=MarkChatReadBody.safeParse(req.body);
  if(!parsed.success) throw new ChatError("Choose a valid message.");
  await chat.read(viewer,idOf(req),parsed.data.throughId); res.json({success:true});
}));
router.post("/collectors/messages/blocks",route(async(req,res,chat,viewer)=>{
  const parsed=SetChatBlockBody.safeParse(req.body);
  if(!parsed.success) throw new ChatError("Choose a member and block preference.");
  const {rows}=await pool.query("SELECT id FROM collector_profiles WHERE id=$1",[parsed.data.memberId]);
  if(!rows.length) throw new ChatError("Member not found.",404);
  await chat.block(viewer,parsed.data.memberId,parsed.data.blocked); res.json({success:true});
}));
router.post("/collectors/messages/conversations/:id/report",route(async(req,res,chat,viewer)=>{
  const parsed=ReportChatConversationBody.safeParse(req.body);
  if(!parsed.success) throw new ChatError("Describe the problem in up to 1,000 characters.");
  await chat.report(viewer,idOf(req),parsed.data.reason); res.json({success:true});
}));
router.get("/collectors/messages/reports",route(async(_req,res,chat,viewer)=>{
  const {rows:[profile]}=await pool.query("SELECT email FROM collector_profiles WHERE id=$1",[viewer]);
  if(!profile || !isAdminEmail(profile.email)) throw new ChatError("Owner access required.",403);
  res.json(await chat.reports());
}));
export default router;
