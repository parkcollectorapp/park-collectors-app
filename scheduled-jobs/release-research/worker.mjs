// Standalone Scheduled Deployment: no database credentials, Brave keys, or dependencies.
import {setTimeout as sleep} from 'node:timers/promises';
import {pathToFileURL} from 'node:url';

export async function run({env=process.env,fetchImpl=fetch,log=console.log,wait=sleep,check=false}={}){
  const secret=env.RELEASE_RESEARCH_TOKEN;
  if(!secret||secret.length<32)throw new Error('Set RELEASE_RESEARCH_TOKEN in this scheduled project’s Secrets (at least 32 characters).');
  let base;
  try{base=new URL(env.PARK_COLLECTORS_APP_URL);}
  catch{throw new Error('Set PARK_COLLECTORS_APP_URL to the published app URL.');}
  if(base.protocol!=='https:'||base.username||base.password||base.search||base.hash||base.pathname!=='/'){
    throw new Error('PARK_COLLECTORS_APP_URL must be the HTTPS origin of the published app.');
  }
  const url=`${base.origin}/api/internal/release-research/${check?'status':'run'}`;
  for(let attempt=0;attempt<3;attempt++){
    let response;
    try{
      response=await fetchImpl(url,{method:check?'GET':'POST',
        headers:{Authorization:`Bearer ${secret}`,Accept:'application/json'},
        redirect:'error',signal:AbortSignal.timeout(8*60*1000)});
    }catch{
      if(attempt<2){await wait(30_000);continue;}
      throw new Error('The published app could not be reached after three attempts. Check its deployment and the job history.');
    }
    if(!response.ok){
      if(([409,429].includes(response.status)||response.status>=500)&&attempt<2){await wait(30_000);continue;}
      // Do not log response bodies or headers: authentication metadata stays private.
      throw new Error(`Published research endpoint returned HTTP ${response.status}. Check app publishing, database changes, and scheduler authorization.`);
    }
    let data;
    try{data=await response.json();}catch{throw new Error('The published endpoint did not return JSON. Publish the new app routes first.');}
    if(check){
      if(data.ready!==true)throw new Error('The published research endpoint is not ready.');
      log('Scheduler authorization and research storage are ready. This check did not run searches or verify Brave.');
      return data;
    }
    if(data.status!=='completed'||!Number.isInteger(data.queriesTotal)||data.queriesTotal<14||data.queriesCompleted!==data.queriesTotal){
      throw new Error('Daily research is incomplete. Review the run in the owner dashboard.');
    }
    log(`Daily research completed for ${data.day}: ${data.queriesCompleted}/${data.queriesTotal} searches; ${data.findingsAdded} new sources found; ${data.productsPublished} products passed automatic publication checks.`);
    return data;
  }
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  run({check:process.argv.includes('--check')}).catch(error=>{
    console.error(error.message);
    process.exitCode=1;
  });
}
