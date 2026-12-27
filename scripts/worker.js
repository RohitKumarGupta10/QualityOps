const fs=require('node:fs'),{spawnSync}=require('node:child_process');
const {read,write,resultMap,classify,summary}=require('./core');
const worker=process.env.WORKER;const plan=read('plan/plan.json');const task=plan.tasks.find(t=>t.id===worker&&t.caseIds.length);
if(!task)throw Error('Unknown or empty worker');
const selected=plan.cases.filter(c=>task.caseIds.includes(c.id)),start=Date.now(),infra=[];const maps=[];
const escapeRx=s=>s.replace(/[.*+?^$${}()|[\]\\]/g,'\\$&');
// Exact selected case title suffix; no shell or user supplied regex.
const grep='(?:'+selected.map(c=>escapeRx(c.title)).join('|')+')$';
for(const build of [1,2]){
 const file='build'+build+'.json';fs.rmSync(file,{force:true});
 const child=spawnSync(process.execPath,[require.resolve('@playwright/test/cli'),'test','--grep',grep],{stdio:'inherit',env:{...process.env,QUALITYOPS_ENV:plan.environment,BUILD_ID:String(build),PLAYWRIGHT_JSON_OUTPUT_NAME:file}});
 if(child.error||child.signal||!fs.existsSync(file)){infra.push('Build '+build+' did not produce results');maps.push({});continue;}
 try{const r=read(file);if(r.errors?.length)infra.push('Build '+build+' reported a runner error');maps.push(resultMap(r));}catch{infra.push('Build '+build+' result unreadable');maps.push({});}
}
const rows=selected.map(c=>{
 const a=maps[0]?.[c.id]||{status:'MISSING',reason:'No result',durationMs:0},b=maps[1]?.[c.id]||{status:'MISSING',reason:'No result',durationMs:0};
 return {...c,build1:a.status,build2:b.status,verdict:classify(a.status,b.status),reason:[a.reason,b.reason].filter(Boolean).filter((x,i,arr)=>arr.indexOf(x)===i).join('; '),durationMs:a.durationMs+b.durationMs};
});
const counts=summary(rows);
write('worker-results/result.json',{worker,startedAt:new Date(start).toISOString(),finishedAt:new Date().toISOString(),durationMs:Date.now()-start,infra,counts,rows});
write('worker-results/quarantine.json',rows.filter(r=>r.verdict==='FLAKY').map(r=>r.id));
console.log(JSON.stringify({worker,counts,infra},null,2));
if(infra.length)process.exitCode=1;
