import { createSupabaseRecovery } from './supabase-recovery.js';
import { createClient } from '@supabase/supabase-js';

const client = createClient(__SUPABASE_URL__, __SUPABASE_KEY__, { auth: { detectSessionInUrl: false, flowType: 'pkce' } });
const recovery = createSupabaseRecovery(client);
export async function requestApi(path, options = {}) {
  const payload = options.body ? JSON.parse(options.body) : {};
  if (path === '/auth/forgot-password') return recovery.request(payload.email, new URL('./?view=app&recovery=1', import.meta.url).href);
  if (path === '/auth/recovery') return recovery.authorize(payload.code);
  if (path === '/auth/reset-password') return recovery.reset(payload.password);
  if (path === '/auth/guest') {
    const { data: current } = await client.auth.getSession();
    if (current.session) throw new Error('이미 로그인되어 있어요. 현재 계정으로 참여해 주세요.');
    if (typeof payload.name !== 'string' || !payload.name.trim() || payload.name.trim().length > 30) throw new Error('닉네임을 30자 이내로 입력해 주세요.');
    const { data, error } = await client.auth.signInAnonymously({ options: { data: { name: payload.name.trim() } } });
    if (error || !data.session) throw new Error('게스트로 참여하지 못했어요. 잠시 후 다시 시도해 주세요.');
    return { ok: true };
  }
  if (path === '/auth/register') {
    const { data, error } = await client.auth.signUp({ email: payload.email.trim(), password: payload.password, options: { data: { name: payload.name.trim() } } });
    if (error) throw new Error(error.message);
    if (!data.session) throw new Error('가입은 접수됐지만 이메일 확인 설정이 켜져 있습니다. 관리자에게 문의해 주세요.');
    return { ok: true };
  }
  if (path === '/auth/login') {
    const { error } = await client.auth.signInWithPassword({ email: payload.email.trim(), password: payload.password });
    if (error) throw new Error('이메일 또는 비밀번호를 확인해 주세요.');
    return { ok: true };
  }
  if (path === '/auth/logout') {
    const { error } = await client.auth.signOut({ scope: 'local' });
    if (error) throw new Error('로그아웃하지 못했습니다. 다시 시도해 주세요.');
    return { ok: true };
  }
  const { data: identity, error: identityError } = await client.auth.getUser();
  if (identityError || !identity.user) {
    if (path === '/me') return { authenticated: false, auth_mode: 'password', user: null, fixed: [], fixed_version: 0 };
    throw new Error('로그인 후 이용해 주세요.');
  }
  if (path === '/imports/everytime') {
    const { data: session } = await client.auth.getSession();
    const response = await fetch(__SUPABASE_URL__ + '/functions/v1/import-everytime', {
      method: 'POST', headers: { 'Content-Type': 'application/json', apikey: __SUPABASE_KEY__, Authorization: 'Bearer ' + session.session.access_token }, body: JSON.stringify(payload),
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || data.message || '시간표를 가져오지 못했어요. 다시 시도해 주세요.');
    return data;
  }
  const { data, error } = await client.rpc('when2meet_api', { p_path: path, p_method: options.method || 'GET', p_payload: payload });
  if (error) { const failure = new Error(error.code === 'P0001' || error.code === '22023' ? error.message : '요청을 처리하지 못했어요. 다시 시도해 주세요.'); failure.code = error.code; throw failure; }
  if (data?.error) throw new Error(data.error);
  if (path === '/me') return { ...data, user: { ...data.user, email: identity.user.email || '', guest: Boolean(identity.user.is_anonymous) } };
  if (/^\/meetings\/[a-f0-9]{32}$/.test(path) && (!options.method || options.method === 'GET')) return { ...data, share_url: __SUPABASE_URL__ + '/functions/v1/meeting-share?id=' + path.split('/').at(-1) };
  return data;
}
