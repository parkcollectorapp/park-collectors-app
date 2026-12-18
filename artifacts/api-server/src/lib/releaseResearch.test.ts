import assert from 'node:assert/strict';
import {after,mock,test} from 'node:test';
import {createServer} from 'node:http';
import {once} from 'node:events';
import express from 'express';
import {GetReleaseResearchInboxResponse,ReviewReleaseResearchFindingResponse} from '@workspace/api-zod';

// Isolated fixtures only. No application database or real credentials are used.
const fixtureToken='fixture-only-not-a-real-secret-12345678901234567890';
process.env.RELEASE_RESEARCH_TOKEN=fixtureToken;
let runRow:Record<string,any>|null=null;
const sources=new Map<string,Record<string,any>>();
const statements:string[]=[];
const pool={query:async(sql:string,p:any[]=[])=>{
  statements.push(sql);
  if(sql.startsWith('INSERT INTO release_research_runs')){
    if(runRow&&runRow.day===p[0]&&['completed','running'].includes(runRow.status))return{rows:[],rowCount:0};
    runRow={day:p[0],status:'running',startedAt:new Date(),finishedAt:null,queriesCompleted:0,queriesTotal:p[2],findingsAdded:0,productsPublished:0,errors:[]};
    return{rows:[{day:p[0]}],rowCount:1};
  }
  if(sql.startsWith('INSERT INTO release_research_findings')){
    if(sources.has(p[1]))return{rows:[],rowCount:0};
    sources.set(p[1],{id:p[0],url:p[1],title:p[2],summary:p[3],sourceImageUrl:p[4],categories:p[5],scopes:p[6],status:'pending',discoveredAt:new Date(),lastSeenAt:new Date(),reviewedAt:null,publishedItemId:null,publishedCategory:null});
    return{rows:[{id:p[0]}],rowCount:1};
  }
  if(sql.startsWith('UPDATE release_research_findings SET last_seen_at')){
    const row=sources.get(p[0])!;
    row.sourceImageUrl??=p[1];
    row.categories=[...new Set([...row.categories,...p[2]])];
    row.scopes=[...new Set([...row.scopes,...p[3]])];
    return{rows:[],rowCount:1};
  }
  if(sql.startsWith('UPDATE release_research_runs SET status=$3')){
    Object.assign(runRow!,{status:p[2],finishedAt:new Date(),queriesCompleted:p[3],findingsAdded:p[4],productsPublished:p[5],errors:p[6]});
    return{rows:[],rowCount:1};
  }
  if(sql.startsWith('UPDATE release_research_findings SET status=$2')){
    const row=[...sources.values()].find(f=>f.id===p[0]);
    if(!row)return{rows:[],rowCount:0};
    Object.assign(row,{status:p[1],reviewedAt:p[1]==='pending'?null:new Date(),reviewedBy:p[2]});
    return{rows:[row],rowCount:1};
  }
  if(sql.includes('FROM release_research_runs'))return{rows:runRow?[runRow]:[],rowCount:runRow?1:0};
  if(sql.includes('SELECT count'))return{rows:[{total:[...sources.values()].filter(f=>f.status===p[0]).length}],rowCount:1};
  if(sql.includes('FROM release_research_findings'))return{rows:[...sources.values()].filter(f=>f.status===p[0]).slice(p[1],p[1]+30)};
  throw Error(`Unexpected database operation: ${sql}`);
}};
mock.module('@workspace/db',{namedExports:{pool}});
mock.module(new URL('./braveSearchTransport.ts',import.meta.url).href,{namedExports:{proxyBraveSearch:async()=>Response.json({web:{results:[]}})}});
mock.module(new URL('./collectorAccess.ts',import.meta.url).href,{namedExports:{
  currentUserId:(req:express.Request)=>req.get('x-test-user')??null,
  getAdminEmail:async(req:express.Request)=>req.get('x-test-user')==='fixture-owner'?'owner@example.invalid':null,
}});
const {canonicalSource,easternDay,researchQueries,researchTokenMatches,runDailyResearch}=await import('./releaseResearch');
const {default:router}=await import('../routes/releaseResearch');
const app=express();app.use(express.json());app.use('/api',router);
const server=createServer(app);server.listen(0,'127.0.0.1');await once(server,'listening');
const address=server.address();if(!address||typeof address==='string')throw Error('Missing test port');
const base=`http://127.0.0.1:${address.port}/api`;
after(()=>new Promise<void>((resolve,reject)=>server.close(e=>e?reject(e):resolve())));

test('covers all seven categories and both regional scopes, and handles Eastern midnight and DST',()=>{
  const queries=researchQueries();
  assert.equal(queries.length,14);
  assert.equal(new Set(queries.map(q=>q.category)).size,7);
  assert.equal(new Set(queries.map(q=>q.scope)).size,2);
  assert.equal(easternDay(new Date('2026-11-09T04:30:00Z')),'2026-11-08');
  assert.equal(easternDay(new Date('2026-07-09T04:30:00Z')),'2026-07-09');
});
test('deduplicates tracking variants without losing product query parameters',()=>{
  assert.equal(canonicalSource('https://example.com/news/?utm_source=x&item=1#photo'),'https://example.com/news?item=1');
  assert.equal(canonicalSource('https://example.com/news?item=2'),'https://example.com/news?item=2');
  assert.equal(canonicalSource('javascript:alert(1)'),null);
  assert.equal(canonicalSource('https://user:password@example.com/article'),null);
  assert.equal(researchTokenMatches(`Bearer ${fixtureToken}`,fixtureToken),true);
  assert.equal(researchTokenMatches('Bearer invalid',fixtureToken),false);
});
test('rejects unauthenticated schedulers and non-owners, including the mounted internal path',async()=>{
  const before=statements.length;
  assert.equal((await fetch(`${base}/internal/release-research/status`)).status,401);
  assert.equal((await fetch(`${base}/internal/release-research/status`,{headers:{Authorization:'Bearer invalid'}})).status,401);
  assert.equal((await fetch(`${base}/collectors/admin/release-research`)).status,401);
  assert.equal((await fetch(`${base}/collectors/admin/release-research`,{headers:{'x-test-user':'fixture-member'}})).status,403);
  assert.equal(statements.length,before);
  const check=await fetch(`${base}/internal/release-research/status`,{headers:{Authorization:`Bearer ${fixtureToken}`}});
  assert.equal(check.status,200);assert.equal(((await check.json()) as {ready:boolean}).ready,true);
});
test('searches once per day, merges repeated articles, and records owner review without catalog writes',async()=>{
  let searches=0;
  const search=async()=>{searches++;return[{title:'New fixture release',url:'https://example.com/fixture?utm_source=test',description:'Source evidence, not a product record.'}];};
  const run=await runDailyResearch({date:new Date('2026-11-09T15:00Z'),search,wait:async()=>{}});
  assert.equal(run.status,'completed');assert.equal(run.queriesCompleted,14);assert.equal(run.findingsAdded,1);
  assert.equal(sources.size,1);assert.equal([...sources.values()][0].categories.length,7);
  await runDailyResearch({date:new Date('2026-11-09T16:00Z'),search,wait:async()=>{}});
  assert.equal(searches,14);
  const inbox=await fetch(`${base}/collectors/admin/release-research`,{headers:{'x-test-user':'fixture-owner'}});
  assert.equal(inbox.status,200);
  const data=GetReleaseResearchInboxResponse.parse(await inbox.json());assert.equal(data.total,1);assert.equal(data.findings[0].status,'pending');
  const review=await fetch(`${base}/collectors/admin/release-research/${data.findings[0].id}`,{
    method:'PATCH',headers:{'x-test-user':'fixture-owner','Content-Type':'application/json'},body:JSON.stringify({status:'approved'}),
  });
  assert.equal(review.status,200);assert.equal(ReviewReleaseResearchFindingResponse.parse(await review.json()).status,'approved');
  assert.ok(statements.every(sql=>!/\b(?:buckets|reference_collections|reference_wishlists|release_alert_deliveries)\b/.test(sql)));
});
test('reports partial failure and retries safely without reopening approved sources',async()=>{
  let calls=0;
  const partial=await runDailyResearch({date:new Date('2026-11-10T15:00Z'),wait:async()=>{},search:async()=>{
    if(++calls===1)throw Error('Injected provider failure');return[{title:'Repeated fixture',url:'https://example.com/fixture'}];
  }});
  assert.equal(partial.status,'partial');assert.equal(partial.queriesCompleted,13);assert.equal(partial.errors.length,1);
  const retry=await runDailyResearch({date:new Date('2026-11-10T15:00Z'),wait:async()=>{},search:async()=>[{title:'Repeated fixture',url:'https://example.com/fixture'}]});
  assert.equal(retry.status,'completed');assert.equal(retry.findingsAdded,0);
  assert.equal([...sources.values()][0].status,'approved');
});
