import test from 'node:test';
import assert from 'node:assert/strict';
import {meetingCardSvg,meetingShareHtml} from '../worker/share-preview.js';
const meeting={id:'a'.repeat(32),title:'<script>악성 & 약속</script>',start_date:'2026-12-03',end_date:'2027-02-02'};
test('shared cards escape titles, display slash dates and use a fixed app destination',()=>{
 const svg=meetingCardSvg(meeting),html=meetingShareHtml(meeting,'https://example.test/share','https://example.test/share?image=1');
 assert.match(svg,/2026\/12\/03 ~ 2027\/02\/02/);assert.doesNotMatch(svg,/<script>/);
 assert.match(html,/property="og:title" content="&lt;script&gt;/);
 assert.match(html,/property="og:image"/);assert.match(html,/location.replace\("https:\/\/0verhydrated.github.io\/when2meet\/\?meeting=a{32}"\)/);
});

test('Pages produces real HTML preview routes and removes deleted meetings on rebuild',async()=>{
 const {mkdtemp,readFile,rm}=await import('node:fs/promises');
 const {tmpdir}=await import('node:os');const {pathToFileURL}=await import('node:url');
 const {writeSharePreviews}=await import('../scripts/write-share-previews.mjs');
 const folder=await mkdtemp(tmpdir()+'/when2meet-previews-'),output=pathToFileURL(folder+'/');
 try {
  await writeSharePreviews(output,[meeting],'https://test.supabase.co');
  const path=new URL('share/'+meeting.id+'/index.html',output),html=await readFile(path,'utf8');
  assert.match(html,/https:\/\/test.supabase.co\/functions\/v1\/meeting-share/);
  assert.match(html,/og:title/);assert.match(html,/2026\/12\/03/);
  await writeSharePreviews(output,[],'https://test.supabase.co');
  await assert.rejects(readFile(path),{code:'ENOENT'});
 }finally{await rm(folder,{recursive:true,force:true});}
});
