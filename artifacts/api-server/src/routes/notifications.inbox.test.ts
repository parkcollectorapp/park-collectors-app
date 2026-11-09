import assert from 'node:assert/strict';
import {once} from 'node:events';
import {createServer} from 'node:http';
import {after,mock,test} from 'node:test';
import express from 'express';
import {GetMemberNotificationInboxResponse} from '@workspace/api-zod';
import {notificationPayload} from '../lib/notificationPresentation';

const events=Array.from({length:45},(_,i)=>({
  id:`event-${i}`,member_id:i<40?'member-a':'member-b',
  kind:['message','sale','offer','wishlist'][i%4],source_id:`source-${i}`,
  thread_id:`thread-${i}`,created_at:new Date(2026,0,1,0,45-i),
  email_error:'PRIVATE TRANSPORT METADATA',
}));
const queries:{sql:string;params:unknown[]}[]=[];
let fail=false;
mock.module('@workspace/db',{namedExports:{pool:{query:async(sql:string,params:unknown[]=[])=>{
  queries.push({sql,params});
  if(fail)throw Error('Injected outage');
  if(sql.startsWith('SELECT id FROM collector_profiles'))return{rows:['member-a','member-b'].includes(String(params[0]))?[{id:params[0]}]:[]};
  const owned=events.filter(e=>e.member_id===params[0]);
  if(sql.includes('count(*)'))return{rows:[{total:owned.length}]};
  return{rows:owned.slice(Number(params[1]),Number(params[1])+30)};
}}}});
mock.module(new URL('../lib/collectorAccess.ts',import.meta.url).href,{namedExports:{
  currentUserId:(req:express.Request)=>req.get('x-test-member')??null,
}});
mock.module(new URL('../lib/memberNotificationTransport.ts',import.meta.url).href,{namedExports:{
  notificationKeys:async()=>({public_key:'fixture-public'}),pushEndpointId:()=>'',validPushSubscription:()=>false,
}});
const {default:router}=await import('./notifications');
const app=express();app.use(express.json());app.use('/api',router);
const server=createServer(app);server.listen(0,'127.0.0.1');await once(server,'listening');
const address=server.address();if(!address||typeof address==='string')throw Error('No test port');
const base=`http://127.0.0.1:${address.port}/api/collectors/notifications/inbox`;
after(()=>new Promise<void>((resolve,reject)=>server.close(error=>error?reject(error):resolve())));

test('requires sign-in and a completed member profile',async()=>{
  assert.equal((await fetch(base)).status,401);
  assert.equal((await fetch(base,{headers:{'x-test-member':'not-a-member'}})).status,403);
  assert.equal((await fetch(base,{headers:{'x-test-member':'member-a','Sec-Fetch-Site':'cross-site'}})).status,403);
});
test('shows only the signed-in member history, regardless of supplied memberId',async()=>{
  const response=await fetch(`${base}?memberId=member-b`,{headers:{'x-test-member':'member-a'}});
  assert.equal(response.status,200);assert.equal(response.headers.get('Cache-Control'),'private, no-store');
  const data=GetMemberNotificationInboxResponse.parse(await response.json());
  assert.equal(data.total,40);assert.equal(data.items.length,30);
  assert.ok(data.items.every(item=>Number(item.id.split('-')[1])<40));
  assert.ok(!JSON.stringify(data).includes('PRIVATE TRANSPORT'));
  assert.ok(queries.filter(q=>q.sql.includes('member_notification_events')).every(q=>q.params[0]==='member-a'&&q.sql.includes('member_id=$1')));
});
test('paginates older alerts instead of hiding history, with a genuine empty page',async()=>{
  const second=await fetch(`${base}?offset=30`,{headers:{'x-test-member':'member-a'}});
  const data=GetMemberNotificationInboxResponse.parse(await second.json());
  assert.equal(data.items.length,10);assert.equal(data.total,40);
  const empty=await fetch(`${base}?offset=60`,{headers:{'x-test-member':'member-a'}});
  assert.equal(GetMemberNotificationInboxResponse.parse(await empty.json()).items.length,0);
  assert.equal((await fetch(`${base}?offset=-1`,{headers:{'x-test-member':'member-a'}})).status,400);
});
test('links each supported alert type to the relevant app area without private message contents',()=>{
  const row={member_id:'member-a',source_id:'listing/1',thread_id:'thread/1',kind:'message'};
  assert.equal(notificationPayload(row).url,'/messages/thread%2F1');
  assert.equal(notificationPayload({...row,thread_id:null}).url,'/messages');
  assert.equal(notificationPayload({...row,kind:'wishlist'}).url,'/listings/listing%2F1');
  assert.equal(notificationPayload({...row,kind:'offer'}).url,'/listings#offers');
  assert.equal(notificationPayload({...row,kind:'sale'}).url,'/orders');
  assert.equal(notificationPayload({...row,kind:'unknown'}).url,'/');
});
test('an outage is an error, not a misleading empty notifications list',async()=>{
  fail=true;
  try{assert.equal((await fetch(base,{headers:{'x-test-member':'member-a'}})).status,503);}
  finally{fail=false;}
});
