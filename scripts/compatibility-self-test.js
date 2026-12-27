const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{spawnSync}=require('node:child_process');
const {matrix,choose,grepFor,aggregate}=require('./compatibility'),{catalog,read,write}=require('./core'),{batches,HEADERS}=require('./sheets');
const root=path.resolve(__dirname,'..'),tmp=fs.mkdtempSync(path.join(os.tmpdir(),'qualityops-compat-'));
function list(browser,grep){const r=spawnSync(process.execPath,[require.resolve('@playwright/test/cli'),'test','--list','--reporter=json',...(grep?['--grep',grep]:[])],{cwd:root,encoding:'utf8',env:{...process.env,QUALITYOPS_ENV:'Production',QUALITYOPS_BROWSER:browser},maxBuffer:20*1024*1024});assert.equal(r.status,0,r.stderr);return catalog(JSON.parse(r.stdout));}
try{
 assert.equal(matrix().length,9);assert.equal(matrix('macos','webkit').length,1);
 const cases=choose(list('chromium'));assert.equal(cases.length,2*new Set(cases.map(c=>c.site)).size);assert.equal(choose(cases,'seqrite').length,2);
 assert.ok(cases.every(c=>c.name.startsWith('Home ')&&!c.qaOnly));
 for(const b of ['chromium','firefox','webkit'])assert.deepEqual(list(b,grepFor(cases)).map(c=>c.id).sort(),cases.map(c=>c.id).sort());
 const cells=matrix('macos'),p={cases:cases.slice(0,2),cells};
 for(const cell of cells)write(path.join(tmp,'compat-'+cell.id,'result.json'),{cell,infra:[],durationMs:100,rows:p.cases.map(c=>({...c,build1:'PASSED',build2:cell.browser==='firefox'?'FAILED':'PASSED',verdict:cell.browser==='firefox'?'FLAKY':'PASSED',durationMs:33}))});
 let d=aggregate(p,tmp);assert.equal(d.status,'FLAKY');assert.equal(d.totals.flaky,2);assert.equal(d.rows.length,6);
 const b=batches('compatibility',{...d,runKey:'fixture',generatedAt:'2026-12-27T00:00:00Z',runUrl:''});
 assert.equal(b.Compatibility.length,6);assert.equal(b.CompatibilityRuns.length,3);for(const [tab,rows] of Object.entries(b))for(const row of rows)assert.equal(row.length,HEADERS[tab].length);
 assert.equal(new Set(b.Compatibility.map(r=>r[0])).size,6);
 fs.rmSync(path.join(tmp,'compat-macos-webkit'),{recursive:true});d=aggregate(p,tmp);assert.equal(d.status,'ERROR');assert.equal(d.totals.broken,2);
 fs.mkdirSync(path.join(tmp,'dashboard'),{recursive:true});fs.copyFileSync(path.join(root,'dashboard/compatibility.html'),path.join(tmp,'dashboard/compatibility.html'));
 fs.mkdirSync(path.join(tmp,'scripts'));fs.copyFileSync(path.join(root,'scripts/dashboard.js'),path.join(tmp,'scripts/dashboard.js'));
 write(path.join(tmp,'compat-plan/plan.json'),p);fs.renameSync(path.join(tmp,'compat-macos-chromium'),path.join(tmp,'chromium-source'));fs.mkdirSync(path.join(tmp,'compat-results'));
 fs.renameSync(path.join(tmp,'chromium-source'),path.join(tmp,'compat-results/compat-macos-chromium'));
 const report=spawnSync(process.execPath,[path.join(root,'scripts/compatibility.js'),'report'],{cwd:tmp,encoding:'utf8',env:{...process.env,GITHUB_OUTPUT:'',GITHUB_STEP_SUMMARY:'',PIPELINE_ERROR:'false'}});assert.equal(report.status,0,report.stderr);
 assert.equal(read(path.join(tmp,'compat-out/payload.json')).status,'ERROR');const html=fs.readFileSync(path.join(tmp,'compat-out/index.html'),'utf8');assert.ok(html.includes('"status":"ERROR"'));assert.ok(!html.includes('/*__DATA__*/null'));
 console.log('PASS: 9 matrix cells, exact test discovery on 3 browser projects, missing cells and flaky verdicts, Sheets records, HTML and email serialization');
}finally{fs.rmSync(tmp,{recursive:true,force:true});}
