const fs=require('node:fs'),crypto=require('node:crypto');
const workers=require('../config/workers.json'),sites=require('../config/sites.json');
const idFor=title=>crypto.createHash('sha256').update(title).digest('hex').slice(0,16);
function specs(report){const out=[];function walk(s){for(const p of s.specs||[])out.push(p);for(const c of s.suites||[])walk(c);}walk(report);return out;}
function catalog(report){
 const seen=new Set();
 return specs(report).map(s=>{
  const title=s.title,site=sites.find(x=>title.startsWith('['+x.name+'] ')),m=title.match(/ @worker-([a-z]+) @(P[1-4])$/);
  if(!site||!m||!workers.some(w=>w.id===m[1]&&w.kind==='browser'))throw Error('Untagged or invalid test: '+title);
  const id=idFor(title);if(seen.has(id))throw Error('Duplicate test '+title);seen.add(id);
  return {id,title,name:title.replace(/^\[[^\]]+\] /,'').replace(/ @worker-.*$/,''),site:site.slug,siteName:site.name,worker:m[1],priority:m[2],qaOnly:m[1]==='payment'};
 });
}
function resultMap(report){
 const out={};for(const spec of specs(report)){
  const t=spec.tests?.[0],last=t?.results?.at(-1),annotations=[...(t?.annotations||[]),...(last?.annotations||[])];
  let status=last?.status==='passed'?'PASSED':last?.status==='skipped'?(annotations.some(a=>a.type==='region-blocked'||String(a.description||'').includes('REGION_BLOCKED:'))?'BLOCKED':'SKIPPED'):last?.status?'FAILED':'MISSING';
  const err=String(last?.error?.message||'');
  const reason=status==='BLOCKED'?'Regional storefront redirected; intended coverage unavailable':status==='SKIPPED'?'Test precondition/coverage not available':status==='MISSING'?'Missing execution result':status==='FAILED'?(/timeout|waiting for/i.test(err)?'Timeout or locator condition':/HTTP|redirect|net::/i.test(err)?'Navigation / HTTP / redirect':/expect|assert/i.test(err)?'Assertion failed':'Execution failure'):'';
  out[idFor(spec.title)]={status,reason,durationMs:Number(last?.duration||0)};
 }return out;
}
function classify(a,b){
 if(a==='MISSING'||b==='MISSING')return 'BROKEN';
 if(a==='PASSED'&&b==='PASSED')return 'PASSED';
 if((a==='PASSED'&&b==='FAILED')||(a==='FAILED'&&b==='PASSED'))return 'FLAKY';
 if(a==='FAILED'||b==='FAILED')return 'BROKEN';
 if(a==='BLOCKED'||b==='BLOCKED')return 'BLOCKED';
 return 'SKIPPED';
}
function summary(rows){return {total:rows.length,passed:rows.filter(r=>r.verdict==='PASSED').length,broken:rows.filter(r=>r.verdict==='BROKEN').length,flaky:rows.filter(r=>r.verdict==='FLAKY').length,blocked:rows.filter(r=>r.verdict==='BLOCKED').length,skipped:rows.filter(r=>r.verdict==='SKIPPED').length};}
function status(t,infra=false){return infra||!t.total?'ERROR':t.broken?'FAILED':t.flaky?'FLAKY':t.blocked||t.skipped?'INCOMPLETE':'PASSED';}
function read(file){return JSON.parse(fs.readFileSync(file,'utf8'));}
function write(file,data){fs.mkdirSync(require('node:path').dirname(file),{recursive:true});fs.writeFileSync(file,JSON.stringify(data,null,2));}
module.exports={workers,sites,idFor,specs,catalog,resultMap,classify,summary,status,read,write};
