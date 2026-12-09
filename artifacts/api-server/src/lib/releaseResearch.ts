import {createHash,randomUUID,timingSafeEqual} from 'node:crypto';
import {setTimeout as pause} from 'node:timers/promises';
import {ReplitConnectors} from '@replit/connectors-sdk';
import {pool} from '@workspace/db';
import {easternDay,RESEARCH_CATEGORIES,RESEARCH_TIMEZONE} from './releaseResearchCategories';
import {publishVerifiedFinding} from './releaseResearchPublisher';

export {easternDay,RESEARCH_CATEGORIES,RESEARCH_TIMEZONE} from './releaseResearchCategories';
const terms={buckets:'"popcorn bucket"',sippers:'sipper',pins:'"Disney pins"',loungefly:'Loungefly',ears:'"ear headband"',medallions:'"Disney medallions"','ice-cream-buckets':'"ice cream bucket" Disney park'};
const regions=[
  {scope:'U.S. parks',q:'("Walt Disney World" OR "Disneyland Resort" OR "Disneyland California")'},
  {scope:'International parks',q:'("Tokyo Disney" OR "Disneyland Paris" OR "Hong Kong Disneyland" OR "Shanghai Disney")'},
];
export function researchQueries(){
  return RESEARCH_CATEGORIES.flatMap(category=>regions.map(region=>({
    category,scope:region.scope,q:`${terms[category]} ${region.q} (new OR release OR coming OR announced)`,
  })));
}
export function canonicalSource(input:unknown):string|null{
  if(typeof input!=='string'||input.length>2048)return null;
  try{
    const url=new URL(input);
    if(url.protocol!=='https:'||url.username||url.password)return null;
    url.hash='';
    for(const key of [...url.searchParams.keys()])if(/^utm_|^(fbclid|gclid|igshid)$/i.test(key))url.searchParams.delete(key);
    url.searchParams.sort();
    if(url.pathname!=='/')url.pathname=url.pathname.replace(/\/+$/,'');
    return url.href;
  }catch{return null;}
}
export function researchTokenMatches(header:unknown,secret=process.env.RELEASE_RESEARCH_TOKEN){
  if(!secret||secret.length<32||typeof header!=='string'||!header.startsWith('Bearer '))return false;
  return timingSafeEqual(createHash('sha256').update(header.slice(7)).digest(),createHash('sha256').update(secret).digest());
}
const connectors=new ReplitConnectors();
type WebResult={title?:unknown;url?:unknown;description?:unknown;thumbnail?:{src?:unknown}};
export async function searchReleaseSources(q:string):Promise<WebResult[]>{
  const path=`/res/v1/web/search?${new URLSearchParams({q,count:'20',freshness:'pw',extra_snippets:'true',safesearch:'moderate',search_lang:'en',country:'ALL'})}`;
  for(let attempt=0;attempt<3;attempt++){
    // This installed SDK's ProxyOptions has no AbortSignal support.
    let timer:ReturnType<typeof setTimeout>|undefined;
    let response:Awaited<ReturnType<typeof connectors.proxy>>;
    try{
      response=await Promise.race([
        connectors.proxy('brave',path,{method:'GET'}),
        new Promise<never>((_resolve,reject)=>{timer=setTimeout(()=>reject(new Error('Brave search timed out.')),25_000);}),
      ]);
    }finally{if(timer)clearTimeout(timer);}
    if(response.ok){
      const body=await response.json() as {web?:{results?:WebResult[]}};
      return Array.isArray(body.web?.results)?body.web.results:[];
    }
    if((response.status===429||response.status>=500)&&attempt<2){await pause(2000*(attempt+1));continue;}
    // Never retain proxy error bodies, which may contain credential or request metadata.
    throw new Error(`Brave search returned HTTP ${response.status}.`);
  }
  throw new Error('Brave search retry limit reached.');
}
const clean=(value:unknown,max:number)=>typeof value==='string'?value.replace(/<[^>]*>/g,' ').replace(/\s+/g,' ').trim().slice(0,max):'';
function safeImageUrl(value:unknown):string|null {
  if(typeof value!=='string'||value.length>2048)return null;
  try {
    const url=new URL(value);
    return url.protocol==='https:'&&!url.username&&!url.password?url.href:null;
  } catch { return null; }
}
export const runColumns=`day,status,started_at AS "startedAt",finished_at AS "finishedAt",
  queries_completed AS "queriesCompleted",queries_total AS "queriesTotal",findings_added AS "findingsAdded",
  products_published AS "productsPublished",errors`;
export const findingColumns=`id,url,title,summary,source_image_url AS "sourceImageUrl",categories,scopes,status,
  discovered_at AS "discoveredAt",last_seen_at AS "lastSeenAt",reviewed_at AS "reviewedAt",
  published_item_id AS "publishedItemId",published_category AS "publishedCategory"`;
export const jsonValue=(value:unknown)=>JSON.parse(JSON.stringify(value));

// Database-backed daily claim protects against duplicate requests and Autoscale instances.
// Expired claims can be retried after a crash; reviewed sources are never silently reopened.
export async function runDailyResearch(options:{
  date?:Date;search?:(q:string)=>Promise<WebResult[]>;wait?:(ms:number)=>Promise<unknown>;
}={}){
  const day=easternDay(options.date),attemptId=randomUUID(),queries=researchQueries();
  const {rows:claims}=await pool.query(`INSERT INTO release_research_runs(day,attempt_id,status,queries_total)
    VALUES($1,$2,'running',$3)
    ON CONFLICT(day) DO UPDATE SET attempt_id=$2,status='running',started_at=now(),finished_at=NULL,
      queries_completed=0,findings_added=0,products_published=0,errors=ARRAY[]::text[],queries_total=$3
    WHERE release_research_runs.status IN ('failed','partial')
       OR (release_research_runs.status='running' AND release_research_runs.started_at<now()-interval '15 minutes')
    RETURNING day`,[day,attemptId,queries.length]);
  if(!claims.length){
    const {rows:[existing]}=await pool.query(`SELECT ${runColumns} FROM release_research_runs WHERE day=$1`,[day]);
    return jsonValue(existing);
  }
  let completed=0,added=0,published=0;
  const touched=new Set<string>();
  const errors:string[]=[];
  try{
    for(const query of queries){
      try{
        await (options.wait??pause)(1100);
        const results=await (options.search??searchReleaseSources)(query.q);
        for(const result of results.slice(0,20)){
          const url=canonicalSource(result.url),title=clean(result.title,400);
          if(!url||!title)continue;
          const id=createHash('sha256').update(url).digest('hex');
          const summary=clean(result.description,4000),imageUrl=safeImageUrl(result.thumbnail?.src);
          const resultInsert=await pool.query(`INSERT INTO release_research_findings(id,url,title,summary,source_image_url,categories,scopes)
            VALUES($1,$2,$3,$4,$5,$6,$7) ON CONFLICT(url) DO NOTHING RETURNING id`,
          [id,url,title,summary,imageUrl,[query.category],[query.scope]]);
          added+=resultInsert.rowCount??0;
          const existingUpdate=await pool.query(`UPDATE release_research_findings SET last_seen_at=now(),
            source_image_url=COALESCE(source_image_url,$2),
            categories=ARRAY(SELECT DISTINCT unnest(categories||$3::text[])),
            scopes=ARRAY(SELECT DISTINCT unnest(scopes||$4::text[])) WHERE url=$1`,
          [url,imageUrl,[query.category],[query.scope]]);
          const findingId=resultInsert.rows[0]?.id??id;
          if(resultInsert.rows.length||existingUpdate.rowCount)touched.add(findingId);
        }
        completed++;
      }catch{
        errors.push(`${query.category} — ${query.scope}: search or storage failed; retry required.`);
      }
    }
    const status=completed===queries.length?'completed':completed?'partial':'failed';
    if(touched.size){
      const findings=await pool.query(`SELECT id,url,title,summary,source_image_url AS "sourceImageUrl"
        FROM release_research_findings WHERE status='pending' AND id=ANY($1::text[]) ORDER BY discovered_at,id`,
      [[...touched]]);
      for(const finding of findings.rows){
        const result=await publishVerifiedFinding(finding);
        if(result.published)published++;
      }
    }
    await pool.query(`UPDATE release_research_runs SET status=$3,finished_at=now(),queries_completed=$4,
      findings_added=$5,products_published=$6,errors=$7 WHERE day=$1 AND attempt_id=$2`,
    [day,attemptId,status,completed,added,published,errors]);
  }catch(error){
    await pool.query(`UPDATE release_research_runs SET status='failed',finished_at=now(),
      errors=ARRAY['Research interrupted; retry required.'] WHERE day=$1 AND attempt_id=$2`,[day,attemptId]);
    throw error;
  }
  const {rows:[run]}=await pool.query(`SELECT ${runColumns} FROM release_research_runs WHERE day=$1`,[day]);
  return jsonValue(run);
}
