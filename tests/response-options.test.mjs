import test from 'node:test';
import assert from 'node:assert/strict';
import { handle } from '../worker/index.js';
import { openDatabase } from '../scripts/database.mjs';

test('Fixed-time choices persist per meeting, preserve privacy, and empty rows retain conflict protection without counting',async()=>{
 const DB=openDatabase();
 const call=async(path,{user='alice',method='GET',data}={})=>{
  const res=await handle(new Request('https://when2meet.example/api'+path,{method,headers:{Origin:'https://when2meet.example','Content-Type':'application/json','oai-authenticated-user-id':user},...(data?{body:JSON.stringify(data)}:{})}),{DB});
  return {status:res.status,body:await res.json()};
 };
 try{
  for(const user of ['alice','bob']) await call('/profile',{user,method:'POST',data:{name:'동명이인'}});
  const date=new Date(Date.now()+9*3600000+86400000).toISOString().slice(0,10),weekday=(new Date(date).getUTCDay()+6)%7;
  await call('/fixed',{method:'PUT',data:{version:0,items:[{name:'비공개 수업',weekday,start:540,end:600}]}});
  assert.equal((await call('/me')).body.features.fixed_overrides,true);
  const created=await call('/meetings',{method:'POST',data:{title:'선택 검증',start_date:date,end_date:date,start_hour:9,end_hour:12,delete_password:'test-delete-password'}}),path='/meetings/'+created.body.id;
  const slots=[540,600,630].map(minute=>date+'|'+minute);
  const saved=await call(path+'/response',{method:'PUT',data:{version:0,slots,allow_fixed:true}});
  assert.deepEqual(saved.body.slots,slots);
  await call(path+'/response',{user:'bob',method:'PUT',data:{version:0,slots:[],allow_fixed:true}});
  let result=(await call(path)).body;
  assert.equal(result.total,1);assert.equal(result.counts[slots[0]],1);assert.deepEqual(result.mine.slots,slots);
  assert.equal((await call('/meetings')).body.meetings[0].response_count,1);
  assert.equal(JSON.stringify(result).includes('비공개'),false);
  await call('/fixed',{method:'PUT',data:{version:1,items:[{name:'다른 수업',weekday,start:540,end:630}]}});
  result=(await call(path)).body;
  assert.equal(result.counts[slots[0]],1);assert.equal(result.counts[slots[1]],0);
  assert.deepEqual(result.mine.slots,[slots[0],slots[2]]);
  assert.equal((await call(path+'/response',{method:'PUT',data:{version:999,slots:[],allow_fixed:true}})).status,409);
  await call(path+'/response',{method:'PUT',data:{version:saved.body.version,slots:[],allow_fixed:true}});
  result=(await call(path)).body;assert.equal(result.total,0);assert.deepEqual(result.participants,[]);assert.ok(result.mine);
 }finally{DB.sqlite.close();}
});

test('62-day meetings save every half-hour and reject a 63rd day', async () => {
 const DB=openDatabase();
 const call=async(path,method='GET',data)=>{const res=await handle(new Request('https://when2meet.example/api'+path,{method,headers:{Origin:'https://when2meet.example','Content-Type':'application/json','oai-authenticated-user-id':'range-user'},...(data?{body:JSON.stringify(data)}:{})}),{DB});return {status:res.status,body:await res.json()};};
 try {
  await call('/profile','POST',{name:'기간 검증'});
  const first=new Date(Date.now()+86400000).toISOString().slice(0,10),offset=d=>new Date(Date.parse(first)+d*86400000).toISOString().slice(0,10);
  const draft={title:'62일 약속',start_date:first,end_date:offset(61),start_hour:0,end_hour:24,delete_password:'test-delete-password'};
  assert.equal((await call('/meetings','POST',{...draft,end_date:offset(62)})).status,400);
  const created=await call('/meetings','POST',draft);assert.equal(created.status,201);
  const slots=Array.from({length:62},(_,d)=>Array.from({length:48},(_,i)=>offset(d)+'|'+i*30)).flat();
  assert.ok(JSON.stringify({slots}).length>50000);
  assert.equal((await call('/meetings/'+created.body.id+'/response','PUT',{version:0,slots,allow_fixed:true})).status,200);
  const result=(await call('/meetings/'+created.body.id)).body;
  assert.equal(Object.keys(result.counts).length,2976);assert.equal(result.counts[offset(61)+'|1410'],1);
  assert.equal((await call('/saved-schedules','POST',{meeting_id:created.body.id,name:'두 달',slots,allow_fixed:true})).status,201);
 }finally{DB.sqlite.close();}
});
