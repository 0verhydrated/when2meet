const invalidLink = () => new Error('재설정 링크가 만료됐거나 유효하지 않아요. 링크를 요청한 브라우저에서 열거나 새 링크를 요청해 주세요.');

export function createSupabaseRecovery(client) {
  let authorized = false;
  return {
    async request(email, redirectTo) {
      const { error } = await client.auth.resetPasswordForEmail(email.trim(), { redirectTo });
      if (error) throw new Error('메일을 보내지 못했어요. 잠시 후 다시 시도해 주세요.');
      return { ok: true };
    },
    async authorize(code) {
      authorized = false;
      if (typeof code !== 'string' || !code) throw invalidLink();
      const { data, error } = await client.auth.exchangeCodeForSession(code);
      if (error || data?.redirectType !== 'recovery' || !data?.session) throw invalidLink();
      authorized = true;
      return { ok: true };
    },
    async reset(password) {
      if (!authorized) throw invalidLink();
      if (typeof password !== 'string' || password.length < 8 || password.length > 128) throw new Error('비밀번호는 8~128자로 입력해 주세요.');
      const { error } = await client.auth.updateUser({ password });
      if (error) throw new Error('비밀번호를 바꾸지 못했어요. 이전과 다른 비밀번호로 다시 시도해 주세요.');
      authorized = false;
      const { error: revokeError } = await client.auth.signOut({ scope: 'global' });
      if (revokeError) await client.auth.signOut({ scope: 'local' });
      return { ok: true };
    },
  };
}
