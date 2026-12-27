import fs from 'node:fs';
export type Entry = {name:string;path:string;kind:string;monitor?:boolean; expectedText?:string; consentRequired?:boolean; maxLoadMs?:number};
export type Site = {name:string;slug:string;base:string;pages:Entry[]};
const live: Site[] = JSON.parse(fs.readFileSync('config/sites.json','utf8'));
const env = process.env.QUALITYOPS_ENV || 'Production';
const envs = JSON.parse(fs.readFileSync('config/environments.json','utf8')) as Record<string,Record<string,string>>;
if(!Object.hasOwn(envs,env))throw Error('Unknown QA environment');
export const sites: Site[] = live.map(site=>{
 if(env==='Production')return site;
 const base=envs[env][site.slug];
 if(!base || !base.startsWith('https://'))throw Error('Missing approved QA URL for '+site.slug);
 return {...site,base};
});
export const tag = (worker:string, priority:string) => ' @worker-'+worker+' @'+priority;
export const target = (site:Site, entry:Entry) => new URL(entry.path, site.base).href;
