import {createHash} from 'node:crypto';
import {mkdir,writeFile,appendFile} from 'node:fs/promises';
const {SUPABASE_URL,SUPABASE_PUBLISHABLE_KEY,PREVIEW_EXPORT_TOKEN,GITHUB_EVENT_NAME,GITHUB_OUTPUT}=process.env;
if (!SUPABASE_URL || !SUPABASE_PUBLISHABLE_KEY || !PREVIEW_EXPORT_TOKEN) throw new Error('Preview build credentials are missing');
const response=await fetch(SUPABASE_URL+'/rest/v1/rpc/when2meet_preview_export',{method:'POST',headers:{apikey:SUPABASE_PUBLISHABLE_KEY,'Content-Type':'application/json'},body:JSON.stringify({p_token:PREVIEW_EXPORT_TOKEN}),signal:AbortSignal.timeout(20000)});
const meetings=await response.json();
if (!response.ok || !Array.isArray(meetings)) throw new Error('Preview metadata export failed');
const json=JSON.stringify(meetings),revision=createHash('sha256').update(json).digest('hex');
await mkdir('.local',{recursive:true});await writeFile('.local/meeting-previews.json',json);await writeFile('.local/preview-revision.txt',revision);
let changed=true;
if(GITHUB_EVENT_NAME==='schedule') {
 try {const current=await fetch('https://0verhydrated.github.io/when2meet/preview-revision.txt',{cache:'no-store',signal:AbortSignal.timeout(10000)});changed=!current.ok || (await current.text()).trim()!==revision;}catch{}
}
if(GITHUB_OUTPUT)await appendFile(GITHUB_OUTPUT,`changed=${changed}\n`);
console.log(`Prepared ${meetings.length} share pages; changed=${changed}`);
