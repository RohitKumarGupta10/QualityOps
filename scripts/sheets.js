// Google Sheets via a dedicated Activepieces webhook OR service account. Secrets never go into artifacts.
const fs=require('node:fs'),crypto=require('node:crypto');
const {read}=require('./core');
const HEADERS={
 Runs:['record_id','run_id','timestamp_utc','environment','scope','status','total','passed','broken','flaky','blocked','skipped','run_url','triage'],
 TestCases:['record_id','run_id','website','module','priority','test','build_1','build_2','verdict','duration_ms','reason','run_url'],
 Workers:['record_id','run_id','worker','state','planned','passed','broken','flaky','blocked','skipped','duration_ms','started_utc','finished_utc'],
 Defects:['record_id','run_id','website','module','priority','test','verdict','reason','review_status','run_url'],
 CompatibilityRuns:['record_id','run_id','timestamp_utc','os','browser','status','total','passed','broken','flaky','blocked','skipped','duration_ms','run_url'],
 Compatibility:['record_id','run_id','website','test','os','browser','device','build_1','build_2','verdict','duration_ms','reason','run_url'],
 Monitor:['record_id','timestamp_utc','total_urls','healthy','failed','regional_blocks','issue_summary','run_url']
};
function batches(mode,input){
 if(mode==='compatibility'){
  const d=input,k=d.runKey;
  return {CompatibilityRuns:d.cells.map(c=>[k+':'+c.id,k,d.generatedAt,c.os,c.browser,c.status,c.total,c.passed,c.broken,c.flaky,c.blocked,c.skipped,c.durationMs,d.runUrl]),Compatibility:d.rows.map(r=>[k+':'+r.os+':'+r.browser+':'+r.id,k,r.siteName,r.name,r.os,r.browser,r.device,r.build1,r.build2,r.verdict,r.durationMs,r.reason,d.runUrl])};
 }
 if(mode==='monitor'){
  const a=input.results||[],key='monitor-'+(process.env.GITHUB_RUN_ID||input.checkedAt)+'-'+(process.env.GITHUB_RUN_ATTEMPT||'1');
  const run=process.env.GITHUB_SERVER_URL&&process.env.GITHUB_REPOSITORY&&process.env.GITHUB_RUN_ID?process.env.GITHUB_SERVER_URL+'/'+process.env.GITHUB_REPOSITORY+'/actions/runs/'+process.env.GITHUB_RUN_ID:'';
  return {Monitor:[[key,input.checkedAt,a.length,a.filter(x=>x.ok).length,a.filter(x=>!x.ok&&!x.blocked).length,a.filter(x=>x.blocked).length,a.filter(x=>!x.ok).map(x=>x.site+' / '+x.name+': '+(x.blocked?'regional block':'probe failed')).join('; ').slice(0,4000),run]]};
 }
 const d=input,k=d.runKey,t=d.totals;
 return {
 Runs:[[k,k,d.generatedAt,d.environment,d.scope,d.status,t.total,t.passed,t.broken,t.flaky,t.blocked,t.skipped,d.runUrl,d.analysis]],
 TestCases:d.rows.map(r=>[k+':'+r.id,k,r.siteName,r.worker,r.priority,r.name,r.build1,r.build2,r.verdict,r.durationMs,r.reason,d.runUrl]),
 Workers:d.workers.map(w=>[k+':'+w.id,k,w.name,w.state,w.planned,w.passed,w.broken,w.flaky,w.blocked,w.skipped,w.durationMs,w.startedAt||'',w.finishedAt||'']),
 Defects:d.defects.map(r=>[k+':'+r.id,k,r.site,r.module,r.priority,r.test,r.verdict,r.reason,r.review,r.runUrl])
 };
}
async function request(url,options={}){
 const res=await fetch(url,{...options,signal:AbortSignal.timeout(30000)});
 if(!res.ok)throw Error('HTTP '+res.status+' from '+new URL(url).hostname);return res;
}
async function token(raw){
 const c=JSON.parse(raw),now=Math.floor(Date.now()/1000),enc=o=>Buffer.from(JSON.stringify(o)).toString('base64url');
 if(c.type!=='service_account'||!c.client_email||!c.private_key)throw Error('Invalid service account JSON');
 const assertion=enc({alg:'RS256',typ:'JWT'})+'.'+enc({iss:c.client_email,scope:'https://www.googleapis.com/auth/spreadsheets',aud:'https://oauth2.googleapis.com/token',iat:now,exp:now+3500});
 const signed=assertion+'.'+crypto.sign('RSA-SHA256',Buffer.from(assertion),c.private_key).toString('base64url');
 const r=await request('https://oauth2.googleapis.com/token',{method:'POST',body:new URLSearchParams({grant_type:'urn:ietf:params:oauth:grant-type:jwt-bearer',assertion:signed})});return (await r.json()).access_token;
}
async function direct(rows,id,raw){
 if(!/^[A-Za-z0-9_-]+$/.test(id))throw Error('Invalid spreadsheet ID');
 const access=await token(raw),base='https://sheets.googleapis.com/v4/spreadsheets/'+id,headers={Authorization:'Bearer '+access,'Content-Type':'application/json'};
 const api=async(suffix,method='GET',body)=>{const r=await request(base+suffix,{method,headers,...(body?{body:JSON.stringify(body)}:{})});return r.json();};
 const meta=await api('?fields=sheets.properties.title');const existing=new Set((meta.sheets||[]).map(x=>x.properties.title));
 const missing=Object.keys(rows).filter(n=>!existing.has(n));
 if(missing.length)await api(':batchUpdate','POST',{requests:missing.map(title=>({addSheet:{properties:{title,gridProperties:{rowCount:1000,columnCount:25,frozenRowCount:1}}}}))});
 for(const [tab,values] of Object.entries(rows)){
  const range=encodeURIComponent(tab+'!A:A'),column=await api('/values/'+range);
  const keys=new Set((column.values||[]).map(x=>String(x[0])));
  const pending=values.filter(v=>!keys.has(String(v[0])));
  if(!keys.size)pending.unshift(HEADERS[tab]);
  if(pending.length)await api('/values/'+encodeURIComponent(tab+'!A1')+':append?valueInputOption=RAW&insertDataOption=INSERT_ROWS','POST',{majorDimension:'ROWS',values:pending});
  console.log(tab+': '+pending.length+' rows appended (including header if new)');
 }
}
async function main(){
 const mode=process.argv[2]||'regression',file=mode==='monitor'?'.monitor-state/latest.json':mode==='compatibility'?'compat-out/report.json':'out/report.json';
 if(!fs.existsSync(file)){console.warn('::warning::No report to export to Google Sheets');return;}
 const rows=batches(mode,read(file)),hook=process.env.SHEETS_WEBHOOK_URL,id=process.env.GOOGLE_SHEET_ID,raw=process.env.GOOGLE_SERVICE_ACCOUNT_JSON;
 if(hook){await request(hook,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({schema:1,event:mode,headers:HEADERS,rows})});console.log('Google Sheets webhook accepted');}
 else if(id&&raw)await direct(rows,id,raw);
 else console.warn('::warning::Google Sheets integration not configured. Set SHEETS_WEBHOOK_URL or GOOGLE_SHEET_ID + GOOGLE_SERVICE_ACCOUNT_JSON.');
}
if(require.main===module)main().catch(e=>{console.error('Google Sheets export failed: '+e.message);process.exitCode=1;});
module.exports={HEADERS,batches};
