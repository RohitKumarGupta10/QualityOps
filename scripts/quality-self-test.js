const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),{spawnSync}=require('node:child_process');
const {classify,status,summary,resultMap,idFor,write,read,specs}=require('./core'),{batches,HEADERS}=require('./sheets');
const root=path.resolve(__dirname,'..'),tmp=fs.mkdtempSync(path.join(os.tmpdir(),'qualityops-'));
const processEnv={...process.env,GITHUB_EVENT_NAME:'workflow_dispatch',GITHUB_OUTPUT:'',GITHUB_STEP_SUMMARY:'',GROQ_API_KEY:'',PIPELINE_ERROR:'false',INPUT_SCOPE:'full',INPUT_WEBSITE:'all',INPUT_PRIORITY:'all',INPUT_MODULES:'all'};
function run(file,args=[],env={},cwd=root){const r=spawnSync(process.execPath,[file,...args],{cwd,encoding:'utf8',env:{...processEnv,...env},maxBuffer:20*1024*1024});assert.equal(r.status,0,r.stderr||r.stdout);return r.stdout;}
try{
 assert.equal(classify('PASSED','FAILED'),'FLAKY');assert.equal(classify('FAILED','SKIPPED'),'BROKEN');assert.equal(classify('PASSED','BLOCKED'),'BLOCKED');assert.equal(classify('PASSED','MISSING'),'BROKEN');
 assert.equal(status(summary([{verdict:'BLOCKED'}])),'INCOMPLETE');
 const spec={title:'test',tests:[{annotations:[{type:'region-blocked'}],results:[{status:'skipped'}]}]};
 assert.equal(resultMap({suites:[{specs:[spec]}]})[idFor('test')].status,'BLOCKED');
 // List real Playwright tests without opening a browser.
 run('scripts/plan.js',[],{INPUT_ENVIRONMENT:'Production'});
 const prod=read(path.join(root,'plan/plan.json'));assert.ok(prod.cases.length>100);assert.ok(prod.cases.every(c=>!c.qaOnly));
 assert.equal(new Set(prod.catalog.map(c=>c.site)).size,7);
 run('scripts/plan.js',[],{INPUT_ENVIRONMENT:'QA OCI',INPUT_WEBSITE:'quickheal-india',INPUT_PRIORITY:'P1',INPUT_MODULES:'payment'});
 const qa=read(path.join(root,'plan/plan.json'));assert.equal(qa.cases.length,1);assert.equal(qa.cases[0].worker,'payment');
 // Verify exact worker selection against the Playwright list reporter.
 const chosen=prod.cases.filter(c=>c.worker==='checkout');
 const escaped=s=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
 const grep='(?:'+chosen.map(c=>escaped(c.title)).join('|')+')$';
 const listed=JSON.parse(run(require.resolve('@playwright/test/cli'),['test','--list','--reporter=json','--grep',grep],{QUALITYOPS_ENV:'Production'}));
 assert.deepEqual(specs(listed).map(s=>s.title).sort(),chosen.map(c=>c.title).sort());
 fs.cpSync(path.join(root,'dashboard'),path.join(tmp,'dashboard'),{recursive:true});
 fs.symlinkSync(path.join(root,'scripts'),path.join(tmp,'scripts'),'dir');
 const c=chosen[0],row={...c,build1:'FAILED',build2:'FAILED',verdict:'BROKEN',durationMs:42,reason:'Assertion failed'};
 write(path.join(tmp,'plan/plan.json'),{...prod,cases:[c]});
 write(path.join(tmp,'results/worker-checkout/result.json'),{worker:'checkout',rows:[row],durationMs:42,infra:[]});
 run('scripts/report.js',[],{},tmp);
 const d=read(path.join(tmp,'out/report.json'));assert.equal(d.status,'FAILED');assert.equal(d.totals.broken,1);assert.equal(d.workers.length,12);assert.equal(d.defects.length,1);
 const p=read(path.join(tmp,'out/payload.json'));assert.equal(p.status,'FAILED');assert.equal(p.totals.broken,1);assert.ok(p.bodyHtml.includes('QualityOps'));
 const rows=batches('regression',d);assert.equal(rows.Runs.length,1);assert.equal(rows.Workers.length,12);assert.equal(rows.Defects.length,1);
 for(const [tab,rs] of Object.entries(rows))for(const r of rs)assert.equal(r.length,HEADERS[tab].length);
 assert.equal(read(path.join(tmp,'site/data.json')).analysis,'See authenticated workflow artifacts for detailed triage.');
 fs.rmSync(path.join(tmp,'results'),{recursive:true,force:true});run('scripts/report.js',[],{},tmp);assert.equal(read(path.join(tmp,'out/report.json')).status,'ERROR');
 console.log('PASS: real catalog, production/QA selection, exact Playwright grep, missing artifact, broken checkout, email payload, 12 workers, Sheets schema and public dashboard data.');
}finally{fs.rmSync(tmp,{recursive:true,force:true});}
