import { createDialog } from './dialog.js';

const preferenceKey = 'when2meet:overview-mode';
let enabled = false;
try { enabled = localStorage.getItem(preferenceKey) === 'on'; } catch {}

export function mountViewSetting(container, onChange = () => {}) {
  container.innerHTML = `<label class="view-setting"><span><strong>한눈에 보기</strong><span class="helper">시간 선택과 참여 현황을 버튼으로 전환하고, 전체 시간표를 화면에 맞춰 보여줘요.</span></span><input type="checkbox" role="switch" aria-label="한눈에 보기" ${enabled ? 'checked' : ''}></label><p class="helper">이 브라우저에 적용돼요. 끄면 기존 화면으로 돌아가요.</p><p class="inline-status" role="status" data-setting-status></p>`;
  container.querySelector('input').onchange = event => {
    enabled = event.target.checked;
    let saved = true;
    try { localStorage.setItem(preferenceKey, enabled ? 'on' : 'off'); } catch { saved = false; }
    container.querySelector('[data-setting-status]').textContent = saved ? '설정을 저장했어요.' : '현재 화면에 적용했어요. 브라우저에서 설정 저장을 허용하지 않았어요.';
    onChange(enabled);
  };
}

export function mountMeetingView(root, meeting, beforeSwitch) {
  const selection = root.querySelector('#selection-panel'), results = root.querySelector('#results');
  const layout = root.querySelector('.vote-layout');
  const bar = document.createElement('div'); bar.className = 'meeting-view-bar';
  bar.innerHTML = '<a class="quiet-button focus-back">내 약속</a><strong class="focus-title"></strong><button type="button" class="quiet-button" data-view-settings>설정</button>';
  bar.querySelector('a').href = root.querySelector('.back-link').href;
  bar.querySelector('strong').textContent = meeting.title;
  bar.querySelector('strong').title = meeting.title;
  const tabs = document.createElement('div'); tabs.className = 'meeting-view-tabs'; tabs.setAttribute('role', 'tablist'); tabs.setAttribute('aria-label', '약속 화면');
  tabs.innerHTML = '<button type="button" role="tab" id="meeting-select-tab" aria-controls="selection-panel">가능한 시간 선택</button><button type="button" role="tab" id="meeting-results-tab" aria-controls="results">전체 참여 현황</button>';
  layout.before(bar, tabs);
  root.style.setProperty('--meeting-rows', (meeting.end_hour - meeting.start_hour) * 2);
  root.style.setProperty('--meeting-days', (Date.parse(meeting.end_date) - Date.parse(meeting.start_date)) / 86400000 + 1);
  let active = 'selection';
  const buttons = [...tabs.querySelectorAll('button')];
  function apply() {
    root.classList.toggle('meeting-focus', enabled);
    document.body.classList.toggle('meeting-focus-active', enabled);
    document.querySelectorAll('.site-header, .site-footer').forEach(element => { element.inert = enabled; });
    tabs.hidden = !enabled;
    for (const [index, panel] of [selection, results].entries()) {
      const selected = (index === 0) === (active === 'selection');
      panel.hidden = enabled && !selected;
      if (enabled) { panel.setAttribute('role', 'tabpanel'); panel.setAttribute('aria-labelledby', buttons[index].id); }
      else { panel.removeAttribute('role'); panel.setAttribute('aria-labelledby', index === 0 ? 'vote-heading' : 'overview-heading'); }
      buttons[index].setAttribute('aria-selected', String(selected)); buttons[index].tabIndex = selected ? 0 : -1;
    }
    if (!enabled) root.querySelectorAll('.schedule-scroll').forEach(scroll => { scroll.scrollTop = 0; scroll.scrollLeft = 0; });
  }
  function select(index) {
    beforeSwitch(); active = index === 0 ? 'selection' : 'results';
    // Close any time-cell details before hiding their panel.
    root.querySelector('#overview-tooltip')?.hidePopover?.();
    apply();
  }
  buttons.forEach((button, index) => { button.onclick = () => select(index); });
  tabs.onkeydown = event => {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault(); const index = event.key === 'Home' ? 0 : event.key === 'End' ? 1 : active === 'selection' ? 1 : 0;
    select(index); buttons[index].focus();
  };
  bar.querySelector('button').onclick = () => {
    beforeSwitch();
    const dialog = createDialog('<h2 id="view-settings-title">보기 설정</h2><div data-view-setting></div><div class="form-actions"><button type="button" class="button" data-close>닫기</button></div>');
    mountViewSetting(dialog.querySelector('[data-view-setting]'), apply);
    dialog.querySelector('[data-close]').onclick = () => dialog.close();
    dialog.showModal();
  };
  apply();
}
