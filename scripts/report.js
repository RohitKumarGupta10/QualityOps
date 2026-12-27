const fs=require('node:fs'),path=require('node:path'),{spawnSync}=require('node:child_process');
const {workers,sites,summary,status,read,write}=require('./core');
const env=process.env;let plan,infra=[];
try{plan=read('plan/plan.json');}catch{plan={environment:'Unknown',scope:'Unknown',catalog:[],cases:[],tasks:[]};infra.push('Execution plan unavailable');}
const rows=[],board=[];
for(const w of workers.filter(w=>w.kind==='browser')){
 const expected=plan.cases.filter(c=>c.worker===w.id);
 if(!expected.length){board.push({...w,state:'NOT_SELECTED',planned:0,durationMs:0,...summary([])});continue;}
 let report;try{report=read('results/worker-'+w.id+'/result.json');if(report.worker!==w.id||!Array.isArray(report.rows))throw Error('invalid worker report');}catch{infra.push('Missing worker artifact: '+w.id);report={rows:[],durationMs:0,infra:[]};}
 if(report.infra?.length)infra.push(w.id+': worker reported infrastructure issue');
 const actual=new Map(report.rows.map(r=>[r.id,r]));
 const cases=expected.map(c=>{
  const r=actual.get(c.id),valid=r&&['PASSED','BROKEN','FLAKY','BLOCKED','SKIPPED'].includes(r.verdict);
  if(!valid){infra.push('Result missing: '+c.id);return {...c,build1:'MISSING',build2:'MISSING',verdict:'BROKEN',reason:'Result not produced',durationMs:0};}
  return {...c,build1:r.build1,build2:r.build2,verdict:r.verdict,reason:r.reason||'',durationMs:Number(r.durationMs)||0};
 });
 rows.push(...cases);const counts=summary(cases);
 board.push({...w,state:status(counts,!!report.infra?.length||cases.some(r=>r.build1==='MISSING'||r.build2==='MISSING')),planned:expected.length,durationMs:report.durationMs||0,startedAt:report.startedAt||'',finishedAt:report.finishedAt||'',...counts});
}
if(env.PIPELINE_ERROR==='true')infra.push('One or more workflow jobs did not complete successfully');
const totals=summary(rows),outcome=status(totals,infra.length>0);
const runUrl=env.GITHUB_SERVER_URL&&env.GITHUB_REPOSITORY&&env.GITHUB_RUN_ID?env.GITHUB_SERVER_URL+'/'+env.GITHUB_REPOSITORY+'/actions/runs/'+env.GITHUB_RUN_ID:'';
const runKey=(env.GITHUB_RUN_ID||'offline')+'-'+(env.GITHUB_RUN_ATTEMPT||'1');
const defects=rows.filter(r=>['BROKEN','FLAKY'].includes(r.verdict)).map(r=>({id:r.id,site:r.siteName,module:r.worker,priority:r.priority,test:r.name,verdict:r.verdict,reason:r.reason,review:'Needs QA review',runUrl}));
const analysisStart=Date.now();
async function main(){
 let analysis='Deterministic triage: '+totals.broken+' broken, '+totals.flaky+' flaky, '+totals.blocked+' blocked. Review failures in their original Playwright artifacts.';
 if(env.GROQ_API_KEY&&defects.length){
  try{
   // Only controlled test metadata and generic classifications, never DOM, keys, customer information or raw errors.
   const body={model:env.GROQ_MODEL||'llama-3.3-70b-versatile',messages:[{role:'system',content:'Summarize provided test outcomes. Do not invent root causes or say a blocked test passed. Give 3 concise triage recommendations.'},{role:'user',content:JSON.stringify({totals,defects:defects.slice(0,50)})}],temperature:0.1,max_tokens:400};
   const r=await fetch('https://api.groq.com/openai/v1/chat/completions',{method:'POST',headers:{Authorization:'Bearer '+env.GROQ_API_KEY,'Content-Type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(20000)});
   if(!r.ok)throw Error('AI HTTP '+r.status);const v=await r.json();
   analysis=String(v.choices?.[0]?.message?.content||analysis).slice(0,2500);
  }catch{analysis+=' Optional AI analysis unavailable; deterministic review retained.';}
 }
 board.push({...workers.find(w=>w.id==='defects'),state:'COMPLETED',planned:rows.length,durationMs:Date.now()-analysisStart,startedAt:new Date(analysisStart).toISOString(),finishedAt:new Date().toISOString(),total:0,passed:0,broken:0,flaky:0,blocked:0,skipped:0});
 const data={schema:1,runKey,runNumber:env.GITHUB_RUN_NUMBER||'',repo:env.GITHUB_REPOSITORY||'RohitKumarGupta10/QUALITYOPS',ref:env.GITHUB_REF_NAME||'main',runUrl,generatedAt:new Date().toISOString(),scope:plan.scope,environment:plan.environment,website:plan.website||'all',priority:plan.priority||'all',status:outcome,totals,workers:board,rows,defects,infra:infra.slice(0,50),analysis};
 write('out/report.json',data);write('site/data.json',{...data,analysis:'See authenticated workflow artifacts for detailed triage.'});
 write('site/catalog.json',plan.catalog);for(const f of ['index.html','app.js','styles.css'])fs.copyFileSync('dashboard/'+f,'site/'+f);
 const md=['# QualityOps task board — '+outcome,'','Run: '+runKey+' | '+data.environment+' | '+data.scope,'','| Worker | State | Planned | Passed | Broken | Flaky | Blocked | Skipped | Duration |','|---|---|---:|---:|---:|---:|---:|---:|---:|',...board.map(w=>`| ${w.name} | ${w.state} | ${w.planned} | ${w.passed} | ${w.broken} | ${w.flaky} | ${w.blocked} | ${w.skipped} | ${Math.round(w.durationMs/1000)}s |`),'','Blocked/skipped are not passes. Defect Intelligence is a reporting worker, not a browser test.','',analysis];
 fs.writeFileSync('out/board.md',md.join('\n'));if(env.GITHUB_STEP_SUMMARY)fs.appendFileSync(env.GITHUB_STEP_SUMMARY,md.join('\n')+'\n');
 // Existing Activepieces contract: build report rows by website; use skipped for regional blocks, no invented pass.
 for(const s of sites){const rs=rows.filter(r=>r.site===s.slug);if(!rs.length)continue;const dir='out/legacy/flaky-report-'+s.slug;fs.mkdirSync(dir,{recursive:true});fs.writeFileSync(dir+'/flaky_report.md',rs.map(r=>`| [${s.name}] ${r.name} | ${r.build1.toLowerCase()} | ${r.build2.toLowerCase()} | ${r.verdict==='BLOCKED'?'SKIPPED':r.verdict} |`).join('\n'));}
 const p=spawnSync(process.execPath,['scripts/dashboard.js','notify','out/legacy'],{encoding:'utf8',env:{...env,EXPECTED_SITES:'',PIPELINE_ERROR:String(infra.length>0),SCOPE_NAME:plan.scope+' / '+plan.environment}});
 if(p.status!==0)throw Error('Notification serialization failed');
 const payload=JSON.parse(p.stdout);payload.status=outcome;payload.body+='\n\n'+analysis;write('out/payload.json',payload);
 if(env.GITHUB_OUTPUT)fs.appendFileSync(env.GITHUB_OUTPUT,'status='+outcome+'\n');
 console.log('QualityOps consolidated: '+outcome+' '+JSON.stringify(totals));
}
main().catch(e=>{console.error(e.message);process.exitCode=1;});
