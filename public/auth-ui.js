export function renderAuth(container, { signup, onSubmit, loginUrl, signupUrl, homeUrl, resetUrl = '', notice = '', unavailable = '' }) {
  container.innerHTML = `<div class="auth-panel"><h1 id="app-heading">${signup ? '회원가입' : '로그인'}</h1><p>${signup ? '이메일과 비밀번호로 가입하고 바로 시작하세요. 이메일 인증은 필요하지 않습니다.' : '가입한 이메일과 비밀번호를 입력해 주세요.'}</p><form id="auth-form">${signup ? '<div class="field"><label for="auth-name">이름</label><input id="auth-name" name="name" autocomplete="nickname" maxlength="30" required></div>' : ''}<div class="field"><label for="auth-email">이메일</label><input id="auth-email" name="email" type="email" autocomplete="email" maxlength="254" required></div><div class="field"><label for="auth-password">비밀번호</label><input id="auth-password" name="password" type="password" autocomplete="${signup ? 'new-password' : 'current-password'}" minlength="8" maxlength="128" required aria-describedby="password-help"></div><p class="helper" id="password-help">비밀번호는 8자 이상 입력해 주세요.</p>${signup ? '<div class="field"><label for="auth-confirm">비밀번호 확인</label><input id="auth-confirm" type="password" autocomplete="new-password" minlength="8" maxlength="128" required></div>' : ''}<p id="auth-status" class="inline-status error" role="alert"></p><div class="form-actions"><button class="button" type="submit">${signup ? '가입하기' : '로그인'}</button></div></form><p class="privacy-note"><a id="auth-switch" href="${signup ? loginUrl : signupUrl}">${signup ? '이미 계정이 있나요? 로그인' : '처음이신가요? 회원가입'}</a></p>${!signup && resetUrl ? `<p><a id="forgot-password" href="${resetUrl}">비밀번호 찾기</a></p>` : ''}<a class="back-link" href="${homeUrl}">홈으로 돌아가기</a></div>`;
  const status = container.querySelector('#auth-status');
  status.textContent = unavailable || notice;
  status.classList.toggle('error', Boolean(unavailable));
  if (unavailable) { container.querySelector('button[type="submit"]').disabled = true; container.querySelectorAll('input').forEach(input => { input.disabled = true; }); }
  container.querySelector('#auth-form').onsubmit = async event => {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.target));
    if (signup && values.password !== container.querySelector('#auth-confirm').value) { status.textContent = '비밀번호가 일치하지 않습니다.'; container.querySelector('#auth-confirm').focus(); return; }
    const button = event.submitter; button.disabled = true; button.textContent = '처리 중…'; status.textContent = '';
    try { await onSubmit(values); }
    catch (error) { status.textContent = error.message; status.classList.add('error'); }
    finally { button.disabled = false; button.textContent = signup ? '가입하기' : '로그인'; }
  };
}

export function renderRecoveryRequest(container, { api, loginUrl }) {
  container.innerHTML = `<div class="auth-panel"><h1 id="app-heading">비밀번호 찾기</h1><p>가입한 이메일로 비밀번호 재설정 링크를 보내드려요.</p><form id="recovery-form"><div class="field"><label for="recovery-email">이메일</label><input id="recovery-email" name="email" type="email" autocomplete="email" maxlength="254" required></div><p class="inline-status" id="recovery-status" role="status"></p><div class="form-actions"><button class="button" type="submit">재설정 링크 보내기</button></div></form><p><a class="back-link" href="${loginUrl}">로그인으로 돌아가기</a></p></div>`;
  const form = container.querySelector('form'), message = container.querySelector('#recovery-status'), button = form.querySelector('button');
  form.onsubmit = async event => {
    event.preventDefault(); if (button.disabled) return; button.disabled = true; message.classList.remove('error'); message.textContent = '메일을 보내는 중…';
    try { await api('/auth/forgot-password', { method: 'POST', body: JSON.stringify({ email: form.elements.email.value.trim() }) }); message.textContent = '해당 이메일로 가입한 계정이 있다면 재설정 링크를 보내드려요. 스팸함도 확인하고, 링크는 지금 브라우저에서 열어 주세요.'; }
    catch (error) { message.textContent = error.message; message.classList.add('error'); }
    finally { button.disabled = false; }
  };
}
export async function renderRecoveryPassword(container, { api, token, code, loginUrl, requestUrl }) {
  container.innerHTML = '<div class="auth-panel"><h1 id="app-heading">비밀번호 재설정</h1><p role="status">재설정 링크를 확인하는 중…</p></div>';
  try { await api('/auth/recovery', { method: 'POST', body: JSON.stringify({ token, code }) }); }
  catch (error) {
    container.innerHTML = `<div class="auth-panel"><h1 id="app-heading">링크를 확인해 주세요</h1><p id="recovery-error" role="alert"></p><a class="button" href="${requestUrl}">새 링크 요청</a></div>`;
    container.querySelector('#recovery-error').textContent = error.message; return;
  }
  container.innerHTML = `<div class="auth-panel"><h1 id="app-heading">새 비밀번호를 입력해 주세요</h1><form id="reset-password-form"><div class="field"><label for="new-password">새 비밀번호</label><input id="new-password" name="password" type="password" autocomplete="new-password" minlength="8" maxlength="128" required></div><div class="field"><label for="confirm-password">새 비밀번호 확인</label><input id="confirm-password" name="confirm" type="password" autocomplete="new-password" minlength="8" maxlength="128" required></div><p class="helper">비밀번호는 8~128자로 입력해 주세요.</p><p id="reset-password-status" class="inline-status error" role="alert"></p><div class="form-actions"><button class="button" type="submit">비밀번호 변경</button></div></form></div>`;
  const form = container.querySelector('form'), message = container.querySelector('#reset-password-status'), button = form.querySelector('button');
  form.onsubmit = async event => {
    event.preventDefault(); if (button.disabled) return;
    if (form.elements.password.value !== form.elements.confirm.value) { message.textContent = '비밀번호가 일치하지 않습니다.'; form.elements.confirm.focus(); return; }
    button.disabled = true; message.textContent = '';
    try { await api('/auth/reset-password', { method: 'POST', body: JSON.stringify({ token, password: form.elements.password.value }) }); location.href = loginUrl; }
    catch (error) { message.textContent = error.message; button.disabled = false; }
  };
}

export function mountGuestEntry(container, { api, returnTo }) {
  const panel = document.createElement('div'); panel.className = 'auth-panel guest-entry';
  panel.innerHTML = '<h2>가입 없이 참여하기</h2><p>함께 볼 닉네임만 입력해 주세요.</p><form><div class="field"><label for="guest-name">닉네임</label><input id="guest-name" name="name" autocomplete="nickname" required maxlength="30"></div><p class="inline-status error" role="alert"></p><button class="button" type="submit">게스트로 참여</button></form><p class="helper">같은 브라우저에서 응답을 다시 수정할 수 있어요. 브라우저 데이터를 지우거나 로그아웃하면 게스트 응답에 다시 접근할 수 없어요.</p>';
  container.prepend(panel);
  panel.querySelector('form').onsubmit = async event => {
    event.preventDefault(); const button = panel.querySelector('button'); if (button.disabled) return; button.disabled = true;
    try { await api('/auth/guest', { method: 'POST', body: JSON.stringify({ name: panel.querySelector('input').value.trim() }) }); location.href = returnTo; }
    catch (error) { panel.querySelector('[role=alert]').textContent = error.message; button.disabled = false; }
  };
}
