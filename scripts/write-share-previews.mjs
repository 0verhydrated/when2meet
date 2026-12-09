import {readFile,mkdir,writeFile,rm} from 'node:fs/promises';
import {meetingShareHtml} from '../worker/share-preview.js';
export async function writeSharePreviews(output,meetings,supabaseUrl) {
 if(!Array.isArray(meetings))throw new Error('Invalid preview metadata');
 const base='https://0verhydrated.github.io/when2meet/';
 await rm(new URL('share/',output),{recursive:true,force:true});
 for(const meeting of meetings) {
  if(!/^[a-f0-9]{32}$/.test(meeting.id)||typeof meeting.title!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(meeting.start_date)||!/^\d{4}-\d{2}-\d{2}$/.test(meeting.end_date))throw new Error('Invalid meeting preview');
  const path=new URL('share/'+meeting.id+'/',output);await mkdir(path,{recursive:true});
  const image=supabaseUrl+'/functions/v1/meeting-share?id='+meeting.id+'&image=1';
  await writeFile(new URL('index.html',path),meetingShareHtml(meeting,base+'share/'+meeting.id+'/',image));
 }
}
export async function writePreparedPreviews(output,supabaseUrl) {
 const path=process.env.MEETING_PREVIEWS_FILE;if(!path)return;
 await writeSharePreviews(output,JSON.parse(await readFile(path,'utf8')),supabaseUrl);
 await writeFile(new URL('preview-revision.txt',output),await readFile('.local/preview-revision.txt','utf8'));
}
