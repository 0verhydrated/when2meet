import test from 'node:test';
import assert from 'node:assert/strict';
import {openDatabase} from '../scripts/database.mjs';
import {handleAuth,sessionUser} from '../server/auth.mjs';

test('guests use private persistent sessions without email accounts and cannot replace a logged-in identity',async()=>{
 const DB=openDatabase(),origin='https://when2meet.example';
 const request=(data,cookie='',source=origin)=>new Request(origin+'/api/auth/guest',{method:'POST',headers:{Origin:source,'Content-Type':'application/json',Cookie:cookie},body:JSON.stringify(data)});
 try {
  assert.equal((await handleAuth(request({name:'가'},'','https://evil.example'),DB,'test')).status,403);
  assert.equal((await handleAuth(request({name:''}),DB,'test')).status,400);
  const first=await handleAuth(request({name:'게스트'}),DB,'test');assert.equal(first.status,201);
  const cookie=first.headers.get('set-cookie').split(';')[0],user=sessionUser(new Request(origin,{headers:{Cookie:cookie}}),DB);
  assert.equal(user.guest,1);assert.equal(DB.sqlite.prepare('select count(*) n from auth_accounts').get().n,0);
  assert.equal((await handleAuth(request({name:'다른 사람'},cookie),DB,'test')).status,409);
  const second=await handleAuth(request({name:'게스트'}),DB,'test');
  const other=sessionUser(new Request(origin,{headers:{Cookie:second.headers.get('set-cookie').split(';')[0]}}),DB);
  assert.notEqual(user.id,other.id);
  const logout=new Request(origin+'/api/auth/logout',{method:'POST',headers:{Origin:origin,Cookie:cookie}});
  await handleAuth(logout,DB,'test');assert.equal(sessionUser(new Request(origin,{headers:{Cookie:cookie}}),DB),null);
 }finally{DB.sqlite.close();}
});
