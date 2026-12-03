import test from 'node:test';
import assert from 'node:assert/strict';
import { handleAuth, sessionUser } from '../server/auth.mjs';
import { openDatabase } from '../scripts/database.mjs';
import { createSupabaseRecovery } from '../public/supabase-recovery.js';

test('Recovery tokens expire, are single-use hashes, resist enumeration and revoke existing sessions', async () => {
  const DB=openDatabase(), emails=[];
  const send=async email=>emails.push(email);
  const call=async(path,data,origin='https://when2meet.example')=>{
    const res=await handleAuth(new Request('https://when2meet.example/api/auth/'+path,{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify(data)}),DB,'recovery-test',send);
    return {status:res.status,body:await res.json(),cookie:res.headers.get('Set-Cookie')};
  };
  try {
    const signup=await call('register',{name:'테스트',email:'recovery@example.com',password:'old-password-2026'});
    const oldSession=new Request('https://when2meet.example',{headers:{Cookie:signup.cookie.split(';')[0]}});
    assert.ok(sessionUser(oldSession,DB));
    assert.equal((await call('forgot-password',{email:'recovery@example.com'},'https://evil.example')).status,403);
    const known=await call('forgot-password',{email:'recovery@example.com'});
    const unknown=await call('forgot-password',{email:'unknown@example.com'});
    assert.deepEqual(known,unknown);
    assert.equal(emails.length,1);
    const token=new URLSearchParams(new URL(emails[0].url).hash.slice(1)).get('reset_token');
    assert.equal(token.length,43);
    assert.equal(JSON.stringify(DB.sqlite.prepare('SELECT * FROM auth_password_resets').all()).includes(token),false);
    assert.equal((await call('recovery',{token})).status,200);
    const short=await call('reset-password',{token,password:'short'});assert.equal(short.status,400);
    assert.equal((await call('reset-password',{token,password:'new-password-2026'})).status,200);
    assert.equal(sessionUser(oldSession,DB),null);
    assert.equal((await call('reset-password',{token,password:'another-password'})).status,400);
    assert.equal((await call('login',{email:'recovery@example.com',password:'old-password-2026'})).status,401);
    assert.equal((await call('login',{email:'recovery@example.com',password:'new-password-2026'})).status,200);
    await call('forgot-password',{email:'recovery@example.com'});
    const nextToken=new URLSearchParams(new URL(emails.at(-1).url).hash.slice(1)).get('reset_token');
    DB.sqlite.prepare('UPDATE auth_password_resets SET expires_at=0').run();
    assert.equal((await call('reset-password',{token:nextToken,password:'third-password'})).status,400);
    await call('forgot-password',{email:'recovery@example.com'});
    assert.equal((await call('forgot-password',{email:'recovery@example.com'})).status,429);
  } finally { DB.sqlite.close(); }
});

test('Supabase password updates require a verified PKCE recovery exchange and cannot be replayed',async()=>{
 const calls=[];
 const client={auth:{
  resetPasswordForEmail:async(...args)=>{calls.push(['email',...args]);return {error:null};},
  exchangeCodeForSession:async code=>({data:{session:{access_token:'test'},redirectType:code==='recovery-code'?'recovery':null},error:null}),
  updateUser:async data=>{calls.push(['password',data]);return {error:null};},
  signOut:async data=>{calls.push(['signOut',data]);return {error:null};},
 }};
 const flow=createSupabaseRecovery(client);
 await assert.rejects(flow.reset('new-password'),/링크/);
 await assert.rejects(flow.authorize('login-code'),/링크/);
 await assert.rejects(flow.reset('new-password'),/링크/);
 await flow.request(' someone@example.com ','https://when2meet.example/?recovery=1');
 assert.deepEqual(calls[0],['email','someone@example.com',{redirectTo:'https://when2meet.example/?recovery=1'}]);
 await flow.authorize('recovery-code');await flow.reset('new-password');
 assert.deepEqual(calls.at(-1),['signOut',{scope:'global'}]);
 await assert.rejects(flow.reset('other-password'),/링크/);
});
