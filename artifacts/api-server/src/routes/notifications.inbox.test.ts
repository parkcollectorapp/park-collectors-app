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
  read_at: null as Date|null,
}));
const queries:{sql:string;params:unknown[]}[]=[];
let fail=false;
mock.module('@workspace/db',{namedExports:{pool:{query:async(sql:string,params:unknown[]=[])=>{
  queries.push({sql,params});
  if(fail)throw Error('Injected outage');
  if(sql.startsWith('SELECT id FROM collector_profiles'))return{rows:['member-a','member-b'].includes(String(params[0]))?[{id:params[0]}]:[]};
  let owned=events.filter(e=>e.member_id===params[0]);
  if(sql.startsWith('UPDATE') && sql.includes('id=$2')) {
    const event=owned.find(e=>e.id===params[1]);
    if(event) event.read_at??=new Date();
    return {rows:event?[event]:[]};
  }
  if(sql.startsWith('UPDATE')) { owned.forEach(e=>e.read_at??=new Date()); return {rows:[]}; }
  if(sql.includes('read_at IS NOT NULL')) owned=owned.filter(e=>e.read_at!==null);
  else if(sql.includes('read_at IS NULL')) owned=owned.filter(e=>e.read_at===null);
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
  assert.equal(notificationPayload({...row,kind:'owner_marketplace_purchase'}).url,'/admin');
  assert.equal(notificationPayload({...row,kind:'unknown'}).url,'/');
});
test('an outage is an error, not a misleading empty notifications list',async()=>{
  fail=true;
  try{assert.equal((await fetch(base,{headers:{'x-test-member':'member-a'}})).status,503);}
  finally{fail=false;}
});
test('read alerts move out of inbox into recipient-only read history, with filtered totals',async()=>{
  const headers={'x-test-member':'member-a'};
  assert.equal((await fetch(`${base}/event-0/read`,{method:'PUT',headers})).status,200);
  const inbox=GetMemberNotificationInboxResponse.parse(await (await fetch(`${base}?status=unread`,{headers})).json());
  assert.equal(inbox.total,39);
  assert.ok(inbox.items.every(e=>e.readAt===null && e.id!=='event-0'));
  const read=GetMemberNotificationInboxResponse.parse(await (await fetch(`${base}?status=read`,{headers})).json());
  assert.equal(read.total,1);assert.equal(read.items[0].id,'event-0');assert.ok(read.items[0].readAt);
  const other=GetMemberNotificationInboxResponse.parse(await (await fetch(`${base}?status=read`,{headers:{'x-test-member':'member-b'}})).json());
  assert.equal(other.total,0);
  assert.equal((await fetch(`${base}/event-0/read`,{method:'PUT',headers:{'x-test-member':'member-b'}})).status,404);
  assert.equal((await fetch(`${base}?status=invalid`,{headers})).status,400);
  assert.equal((await fetch(`${base}/read-all`,{method:'POST',headers})).status,200);
  const empty=GetMemberNotificationInboxResponse.parse(await (await fetch(`${base}?status=unread`,{headers})).json());
  const archive=GetMemberNotificationInboxResponse.parse(await (await fetch(`${base}?status=read`,{headers})).json());
  assert.equal(empty.total,0);assert.equal(archive.total,40);assert.equal(archive.items.length,30);
});
