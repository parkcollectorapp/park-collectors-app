import {test} from 'node:test';
import assert from 'node:assert/strict';
import {run} from './worker.mjs';
const env={PARK_COLLECTORS_APP_URL:'https://example.com',RELEASE_RESEARCH_TOKEN:'a'.repeat(48)};
const result={day:'2026-11-09',status:'completed',queriesCompleted:14,queriesTotal:14,findingsAdded:4,productsPublished:2};
test('calls only the authenticated production endpoint and never logs credentials',async()=>{
  const logs=[];
  await run({env,log:s=>logs.push(s),fetchImpl:async(url,init)=>{
    assert.equal(url,'https://example.com/api/internal/release-research/run');
    assert.equal(init.method,'POST');
    assert.equal(init.headers.Authorization,`Bearer ${env.RELEASE_RESEARCH_TOKEN}`);
    assert.equal(init.redirect,'error');
    return Response.json(result);
  }});
  assert.equal(logs.length,1);
  assert.ok(logs[0].includes('14/14'));
  assert.ok(logs[0].includes('2 products passed automatic publication checks'));
  assert.ok(!logs[0].includes(env.RELEASE_RESEARCH_TOKEN));
});
test('checks connectivity without running research',async()=>{
  await run({env,check:true,log:()=>{},fetchImpl:async(url,init)=>{
    assert.equal(init.method,'GET');assert.ok(url.endsWith('/status'));return Response.json({ready:true});
  }});
});
test('refuses missing credentials and non-HTTPS URLs before making requests',async()=>{
  await assert.rejects(run({env:{...env,RELEASE_RESEARCH_TOKEN:''}}),/Secrets/);
  await assert.rejects(run({env:{...env,PARK_COLLECTORS_APP_URL:'http://example.com'}}),/HTTPS/);
});
test('retries busy and partial runs; does not call a partial run successful',async()=>{
  let calls=0;
  await run({env,wait:async()=>{},log:()=>{},fetchImpl:async()=>{
    calls++;return calls<3?Response.json({}, {status:502}):Response.json(result);
  }});
  assert.equal(calls,3);
  await assert.rejects(run({env,log:()=>{},fetchImpl:async()=>Response.json({...result,status:'partial',queriesCompleted:4})}),/incomplete/);
});
test('fails rather than treating an HTML sign-in page or rejected token as success',async()=>{
  await assert.rejects(run({env,fetchImpl:async()=>new Response('<html>sign in</html>')}),/JSON/);
  await assert.rejects(run({env,fetchImpl:async()=>Response.json({private:'not logged'},{status:401})}),/HTTP 401/);
});
