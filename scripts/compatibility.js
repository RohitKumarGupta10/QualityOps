const fs=require('node:fs'),path=require('node:path'),{spawnSync}=require('node:child_process');
const {catalog,resultMap,classify,summary,status,read,write,sites}=require('./core');
const OS={linux:'ubuntu-24.04',windows:'windows-latest',macos:'macos-latest'};
const BROWSERS=['chromium','firefox','webkit'];
const cli=()=>require.resolve('@playwright/test/cli');
const escapeRx=s=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
const grepFor=cases=>'(?:'+cases.map(c=>escapeRx(c.title)).join('|')+')$';
function matrix(os='all',browser='all'){
 if(os!=='all'&&!Object.hasOwn(OS,os)||browser!=='all'&&!BROWSERS.includes(browser))throw Error('Invalid platform selection');
 return Object.entries(OS).filter(([k])=>os==='all'||k===os).flatMap(([os,runner])=>BROWSERS.filter(b=>browser==='all'||browser===b).map(browser=>({id:os+'-'+browser,os,runner,browser})));
}
function choose(all,website='all'){
 if(website!=='all'&&!sites.some(s=>s.slug===website))throw Error('Invalid website');
 return all.filter(c=>(website==='all'||website===c.site)&&!c.qaOnly&&(c.name==='Home loads and has business content'||c.name==='Home mobile layout'));
}
function plan(){
 const cells=matrix(process.env.INPUT_OS||'all',process.env.INPUT_BROWSER||'all');
 const r=spawnSync(process.execPath,[cli(),'test','--list','--reporter=json'],{encoding:'utf8',env:{...process.env,QUALITYOPS_ENV:'Production',QUALITYOPS_BROWSER:'chromium'},maxBuffer:20*1024*1024});
 if(r.status!==0)throw Error('Catalog discovery failed: '+r.stderr);
 const cases=choose(catalog(JSON.parse(r.stdout)),process.env.INPUT_WEBSITE||'all');
 if(!cases.length)throw Error('No compatibility cases selected');
 write('compat-plan/plan.json',{cases,cells});
 if(process.env.GITHUB_OUTPUT)fs.appendFileSync(process.env.GITHUB_OUTPUT,'matrix='+JSON.stringify(cells)+'\n');
 console.log(cases.length+' cases x '+cells.length+' configurations x 2 builds');
}
function run(){
 const p=read('compat-plan/plan.json'),cell=p.cells.find(c=>c.id===process.env.CELL);
 if(!cell)throw Error('Unknown platform cell');
 const actual={linux:'linux',windows:'win32',macos:'darwin'}[cell.os];if(process.platform!==actual)throw Error('Runner OS mismatch');
 const maps=[],infra=[],start=Date.now();
 for(const b of [1,2]){
  const file='build'+b+'.json';fs.rmSync(file,{force:true});
  const r=spawnSync(process.execPath,[cli(),'test','--grep',grepFor(p.cases)],{stdio:'inherit',env:{...process.env,QUALITYOPS_ENV:'Production',QUALITYOPS_BROWSER:cell.browser,BUILD_ID:String(b),PLAYWRIGHT_JSON_OUTPUT_NAME:file}});
  if(r.error||r.signal||!fs.existsSync(file)){infra.push('Build '+b+' did not produce results');maps.push({});continue;}
  try{const report=read(file);if(report.errors?.length)infra.push('Build '+b+' runner error');maps.push(resultMap(report));}catch{infra.push('Build '+b+' unreadable');maps.push({});}
 }
 const rows=p.cases.map(c=>{const a=maps[0]?.[c.id]||{status:'MISSING',reason:'No result',durationMs:0},b=maps[1]?.[c.id]||{status:'MISSING',reason:'No result',durationMs:0};return {...c,build1:a.status,build2:b.status,verdict:classify(a.status,b.status),durationMs:a.durationMs+b.durationMs,reason:[...new Set([a.reason,b.reason].filter(Boolean))].join('; ')};});
 write('compat-cell/result.json',{cell,rows,infra,durationMs:Date.now()-start});
 if(infra.length)process.exitCode=1;
}
function aggregate(plan,reportDir,workflowError=false){
 const rows=[],cells=[],infra=[];
 for(const cell of plan.cells){
  let report;try{report=read(path.join(reportDir,'compat-'+cell.id,'result.json'));if(report.cell?.id!==cell.id||!Array.isArray(report.rows))throw Error();}catch{infra.push('Missing '+cell.id);report={rows:[],infra:[],durationMs:0};}
  if(report.infra?.length)infra.push(cell.id+': runner error');
  const found=new Map(report.rows.map(r=>[r.id,r]));
  const cr=plan.cases.map(c=>{
   const r=found.get(c.id),valid=r&&['PASSED','BROKEN','FLAKY','BLOCKED','SKIPPED'].includes(r.verdict)&&['PASSED','FAILED','MISSING','BLOCKED','SKIPPED'].includes(r.build1)&&['PASSED','FAILED','MISSING','BLOCKED','SKIPPED'].includes(r.build2);
   if(!valid||r.build1==='MISSING'||r.build2==='MISSING')infra.push(cell.id+' missing execution '+c.id);
   return {...c,os:cell.os,browser:cell.browser,device:c.name==='Home mobile layout'?'390px viewport':'Desktop',build1:valid?r.build1:'MISSING',build2:valid?r.build2:'MISSING',verdict:valid?classify(r.build1,r.build2):'BROKEN',durationMs:valid?Number(r.durationMs)||0:0,reason:valid?String(r.reason||''):'Result not produced'};
  });
  rows.push(...cr);const totals=summary(cr);
  cells.push({...cell,...totals,status:status(totals,report.infra?.length>0||cr.some(r=>r.build1==='MISSING'||r.build2==='MISSING')),durationMs:report.durationMs||0});
 }
 if(workflowError)infra.push('Compatibility workflow infrastructure failure');
 return {rows,cells,infra,totals:summary(rows),status:status(summary(rows),infra.length>0)};
}
function report(){
 let p,missing=false;try{p=read('compat-plan/plan.json');}catch{p={cases:[],cells:[]};missing=true;}
 const d=aggregate(p,'compat-results',missing||process.env.PIPELINE_ERROR==='true');
 const e=process.env,runUrl=e.GITHUB_SERVER_URL&&e.GITHUB_REPOSITORY&&e.GITHUB_RUN_ID?e.GITHUB_SERVER_URL+'/'+e.GITHUB_REPOSITORY+'/actions/runs/'+e.GITHUB_RUN_ID:'';
 Object.assign(d,{runKey:(e.GITHUB_RUN_ID||'offline')+'-'+(e.GITHUB_RUN_ATTEMPT||'1'),generatedAt:new Date().toISOString(),runUrl});
 write('compat-out/report.json',d);
 const html=fs.readFileSync('dashboard/compatibility.html','utf8').replace('/*__DATA__*/null',()=>JSON.stringify(d).replace(/</g,'\\u003c'));
 fs.writeFileSync('compat-out/index.html',html);
 for(const cell of d.cells){const dir='compat-out/legacy/flaky-report-'+cell.id;fs.mkdirSync(dir,{recursive:true});fs.writeFileSync(dir+'/flaky_report.md',d.rows.filter(r=>r.os===cell.os&&r.browser===cell.browser).map(r=>'| ['+cell.os+' / '+cell.browser+'] '+r.siteName+' - '+r.name+' | '+r.build1.toLowerCase()+' | '+r.build2.toLowerCase()+' | '+(r.verdict==='BLOCKED'?'SKIPPED':r.verdict)+' |').join('\n'));}
 const n=spawnSync(process.execPath,['scripts/dashboard.js','notify','compat-out/legacy'],{encoding:'utf8',env:{...e,EXPECTED_SITES:'',SCOPE_NAME:'Cross-platform compatibility',PIPELINE_ERROR:String(d.infra.length>0)}});
 if(n.status!==0)throw Error('Could not serialize compatibility email');
 const payload=JSON.parse(n.stdout);payload.status=d.status;write('compat-out/payload.json',payload);
 const md=['## Cross-platform compatibility — '+d.status,'','| OS | Browser | Passed | Broken | Flaky | Blocked | Skipped |','|---|---|---:|---:|---:|---:|---:|',...d.cells.map(c=>'| '+[c.os,c.browser,c.passed,c.broken,c.flaky,c.blocked,c.skipped].join(' | ')+' |'),'','Download **compatibility-report** and open index.html for filters.'];
 if(e.GITHUB_STEP_SUMMARY)fs.appendFileSync(e.GITHUB_STEP_SUMMARY,md.join('\n')+'\n');if(e.GITHUB_OUTPUT)fs.appendFileSync(e.GITHUB_OUTPUT,'status='+d.status+'\n');
 console.log(d.status,JSON.stringify(d.totals));
}
if(require.main===module){const cmd=process.argv[2];if(cmd==='plan')plan();else if(cmd==='run')run();else if(cmd==='report')report();else throw Error('Choose plan, run or report');}
module.exports={matrix,choose,grepFor,aggregate};
