import { h, field, select } from './ui.js?v=20261208-cloud1';
import { placeAliases } from './campus-places.js?v=20261208-cloud1';

const key = 'wugui-recent-location-names';
const normalize = (value) => value.toLowerCase().replace(/\s+/g, '');

function recentNames() {
  try {
    const saved = JSON.parse(localStorage.getItem(key) || '[]');
    if (Array.isArray(saved)) return saved.filter((name) => typeof name === 'string').slice(0, 5);
  } catch {}
  return [];
}

export function placePicker(places, label, placeholder, initial, onChange, { remember = false } = {}) {
  const control = select([], '', (value) => {
    if (value && remember) {
      try { localStorage.setItem(key, JSON.stringify([value, ...recentNames().filter((name) => name !== value)].slice(0, 5))); } catch {}
    }
    onChange?.(value);
  });
  const query = h('input', { class: 'input', type: 'search', maxlength: 42, autocomplete: 'off',
    placeholder: '例如总图、四教', oninput: draw });
  const status = h('span', { class: 'form-hint', role: 'status' });
  function draw() {
    const current = control.options.length ? control.value : initial;
    const text = normalize(query.value);
    const names = places.filter(({ name, parent }) => !text ||
      [name, parent || '', ...placeAliases(name)].some((alias) => normalize(alias).includes(text))).map(({ name }) => name);
    const recent = !text && remember ? recentNames().filter((name) => names.includes(name)) : [];
    control.replaceChildren(h('option', { value: '' }, placeholder));
    if (recent.length) control.append(h('optgroup', { label: '最近使用' }, ...recent.map((name) => h('option', { value: name }, name))));
    if (current && !names.includes(current)) control.append(h('option', { value: current }, current));
    control.append(...names.filter((name) => !recent.includes(name)).map((name) => h('option', { value: name }, name)));
    control.value = current || '';
    status.textContent = text ? names.length + ' 个地点符合' : '';
  }
  draw();
  return { control, element: h('div', { class: 'stack place-picker' }, field('搜索' + label, query), field(label, control), status) };
}
