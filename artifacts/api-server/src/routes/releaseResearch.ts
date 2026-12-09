import {Router} from 'express';
import {pool} from '@workspace/db';
import {GetReleaseResearchInboxResponse,ReviewReleaseResearchFindingBody,ReviewReleaseResearchFindingResponse,RunOwnerReleaseResearchResponse} from '@workspace/api-zod';
import {currentUserId,getAdminEmail} from '../lib/collectorAccess';
import {findingColumns,jsonValue,researchTokenMatches,runColumns,runDailyResearch} from '../lib/releaseResearch';
const router=Router();
const ownerPath='/collectors/admin/release-research';
const internalPath='/internal/release-research';

router.use([ownerPath,internalPath],async(req,res,next)=>{
  res.setHeader('Cache-Control','private, no-store');
  if(req.baseUrl.endsWith(internalPath)){
    if(!process.env.RELEASE_RESEARCH_TOKEN||process.env.RELEASE_RESEARCH_TOKEN.length<32){res.status(503).json({error:'Daily research scheduler authorization is not configured.'});return;}
    if(!researchTokenMatches(req.headers.authorization)){res.status(401).json({error:'Scheduler authorization required.'});return;}
  }else if(!await getAdminEmail(req)){
    res.status(currentUserId(req)?403:401).json({error:'Owner access is required.'});return;
  }
  next();
});
router.get(`${internalPath}/status`,async(_req,res)=>{
  const {rows}=await pool.query(`SELECT ${runColumns} FROM release_research_runs ORDER BY day DESC LIMIT 1`);
  res.json({ready:true,lastRun:jsonValue(rows[0]??null)});
});
router.get(ownerPath,async(req,res)=>{
  const status=String(req.query.status??'pending'),offset=Number(req.query.offset??0);
  if(!['pending','approved','rejected','published'].includes(status)||!Number.isInteger(offset)||offset<0||offset>100000){res.status(400).json({error:'Choose a valid review status and page.'});return;}
  const [runs,findings,total]=await Promise.all([
    pool.query(`SELECT ${runColumns} FROM release_research_runs ORDER BY day DESC LIMIT 7`),
    pool.query(`SELECT ${findingColumns} FROM release_research_findings WHERE status=$1 ORDER BY discovered_at,id LIMIT 30 OFFSET $2`,[status,offset]),
    pool.query('SELECT count(*)::int AS total FROM release_research_findings WHERE status=$1',[status]),
  ]);
  res.json(GetReleaseResearchInboxResponse.parse(jsonValue({runs:runs.rows,findings:findings.rows,total:total.rows[0].total})));
});
router.patch(`${ownerPath}/:id`,async(req,res)=>{
  const body=ReviewReleaseResearchFindingBody.safeParse(req.body);
  if(!body.success){res.status(400).json({error:'Choose pending, approved, or rejected.'});return;}
  const {rows:[finding]}=await pool.query(`UPDATE release_research_findings SET status=$2,
    reviewed_at=CASE WHEN $2='pending' THEN NULL ELSE now() END,
    reviewed_by=CASE WHEN $2='pending' THEN NULL ELSE $3 END WHERE id=$1 RETURNING ${findingColumns}`,
  [String(req.params.id),body.data.status,currentUserId(req)]);
  if(!finding){res.status(404).json({error:'Finding not found.'});return;}
  // Approval is of the source for follow-up catalog work, not publication of unverified products.
  res.json(ReviewReleaseResearchFindingResponse.parse(jsonValue(finding)));
});
router.post([ownerPath,`${internalPath}/run`],async(_req,res)=>{
  const run=await runDailyResearch();
  if(run.status==='running'){res.status(409).json({error:'Today’s search is already running.'});return;}
  if(run.status!=='completed'){res.status(502).json({error:'Some searches failed. Findings were saved, but the daily search is not complete.',run});return;}
  res.json(RunOwnerReleaseResearchResponse.parse(run));
});
export default router;
