export const formatDate = date => String(date).replaceAll('-', '/');
export function parseDate(value) {
  if (!/^\d{4}\/\d{2}\/\d{2}$/.test(value)) return '';
  const iso = value.replaceAll('/', '-'), timestamp = Date.parse(iso);
  return Number.isFinite(timestamp) && new Date(timestamp).toISOString().slice(0, 10) === iso ? iso : '';
}

// The text field keeps a consistent format; the native picker retains calendar input.
export function mountDateField(input, { min = '', max = '' } = {}) {
  const wrapper = document.createElement('div'); wrapper.className = 'date-field';
  input.before(wrapper); wrapper.append(input);
  const picker = document.createElement('input'); picker.type = 'date'; picker.className = 'native-date-picker'; picker.tabIndex = -1; picker.setAttribute('aria-hidden', 'true');
  const button = document.createElement('button'); button.type = 'button'; button.className = 'date-picker-button'; button.textContent = '달력';
  button.setAttribute('aria-label', document.querySelector(`label[for="${input.id}"]`).textContent + ' 달력 열기');
  wrapper.append(button, picker);
  function validate() {
    const value = parseDate(input.value);
    input.setCustomValidity(!value ? '날짜를 YYYY/MM/DD 형식으로 입력해 주세요.' : value < min || max && value > max ? '선택 가능한 날짜 범위를 확인해 주세요.' : '');
    picker.value = value;
  }
  const field = {
    get value() { return parseDate(input.value); },
    setValue(value) { input.value = formatDate(value); validate(); },
    setBounds(first, last = '') { min = first; max = last; picker.min = min; picker.max = max; validate(); },
  };
  input.addEventListener('input', validate);
  picker.onchange = () => { if (!picker.value) return; field.setValue(picker.value); input.dispatchEvent(new Event('change', { bubbles: true })); };
  button.onclick = () => { if (picker.showPicker) picker.showPicker(); else { picker.focus(); picker.click(); } };
  field.setBounds(min, max); return field;
}
