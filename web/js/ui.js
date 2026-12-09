/* UI 工具箱：DOM 构造、图标、卡片、表单和弹窗。
   不引入任何前端框架，保持「零构建、秒开」。 */

import { loadPhoto } from './cloud.js';
export const h = (tag, attrs = {}, ...children) => {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'text') el.textContent = v;
    else if (k === 'dataset') Object.assign(el.dataset, v);
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else if (tag==='img' && k==='src' && typeof v==='string' && v.startsWith('/api/media/')) loadPhoto(el,v);
    else if (k === 'value') el.value = v;
    else el.setAttribute(k, v === true ? '' : String(v));
  }
  mount(el, ...children);
  return el;
};

/* 语义化别名：和 h() 的写法保持一致 */
function mount(parent, ...children) {
  parent.append(...children.flat(Infinity).filter((value) => value != null && value !== false));
}

const svg = (path, extra = {}) => {
  const el = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  el.setAttribute('viewBox', '0 0 24 24');
  el.setAttribute('aria-hidden', 'true');
  for (const [k, v] of Object.entries(extra)) el.setAttribute(k, v);
  el.innerHTML = path;
  return el;
};

const ICONS = {
  chevron: '<path d="M9 6l6 6-6 6" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round"/>',
  pin: '<path d="M12 21s7-6.3 7-11a7 7 0 10-14 0c0 4.7 7 11 7 11z" stroke="currentColor" stroke-width="1.8" fill="none"/><circle cx="12" cy="10" r="2.6" stroke="currentColor" stroke-width="1.8" fill="none"/>',
  clock: '<circle cx="12" cy="12" r="8.5" stroke="currentColor" stroke-width="1.8" fill="none"/><path d="M12 7.5V12l3 2" stroke="currentColor" stroke-width="1.8" fill="none" stroke-linecap="round"/>',
};

const icon = (name, cls) =>
  svg(ICONS[name] || '', { class: cls ? `ic ${cls}` : 'ic' });

/* ---------------- 提示 ---------------- */

export function toast(message, kind = '') {
  const box = document.getElementById('toasts');
  const el = h('div', { class: `toast ${kind ? 'toast--' + kind : ''}` }, message);
  box.append(el);
  setTimeout(() => { el.style.opacity = '0'; el.style.transition = 'opacity .3s'; }, 2600);
  setTimeout(() => el.remove(), 3000);
}

/* ---------------- 通用片段 ---------------- */

const TIER_TEXT = { high: '高度相似', confirm: '需要你确认', weak: '可能相关' };

function tierBadge(tier) {
  if (!tier || tier === 'hidden') return null;
  return h('span', { class: `badge badge--${tier} badge--dot` }, TIER_TEXT[tier] || tier);
}

function itemStatusBadge(item) {
  const labels = { claiming: '认领中', closed: '已结束', withdrawn: '已撤回' };
  if (item.status === 'active' && (item.kind === 'lost' || item.kind === 'found')) {
    const found = item.kind === 'found';
    return h('span', { class: found ? 'badge badge--high' : 'badge badge--confirm' }, found ? '待认领' : '寻找中');
  }
  return h('span', { class: 'badge badge--plain' }, labels[item.status] || '状态待确认');
}

/* 线索卡片（效果图里的 MatchCard） */
export function matchCard(match) {
  const item = match.item;
  const cover = item.cover_url || '';
  const badge = tierBadge(match.tier);
  const placeholder = () => h('span', { class: 'card__placeholder' }, '暂无图片');
  const card = h('a', { class: 'card', href: '#/items/' + encodeURIComponent(item.id), dataset: { id: item.id } },
    h('div', { class: 'card__media' },
      cover
        ? h('img', { src: cover, alt: item.canonical_desc || '', loading: 'lazy',
          onerror: (event) => event.currentTarget.replaceWith(placeholder()) })
        : placeholder(),
    ),
    h('div', { class: 'card__body' },
      h('div', { class: 'card__tags' }, itemStatusBadge(item), badge),
      h('h3', { class: 'card__title' }, h('span', {}, item.title || '未识别物品'), icon('chevron')),
      h('div', { class: 'card__meta' },
        h('span', {}, icon('pin'), item.location || '地点待补充'),
        h('span', {}, icon('clock'), item.occurred_text || '时间未填'),
      ),
      match.explain && match.explain.length
        ? h('div', { class: 'card__explain' }, h('b', {}, '相似点：'), match.explain.join(' · '))
        : null,
      match.differences?.length
        ? h('div', { class: 'card__explain card__difference' }, h('b', {}, '需要核对：'), match.differences.join(' · '))
        : null,
    ),
  );
  return card;
}

export function emptyState(title, desc, action) {
  return h('div', { class: 'empty' }, h('strong', {}, title), h('div', {}, desc), action || null);
}

let fieldNumber = 0;
export function field(labelText, control, hint) {
  const controlId = control.id || `field-${++fieldNumber}`;
  const hintId = `${controlId}-hint`;
  control.id = controlId;
  if (hint) control.setAttribute('aria-describedby', hintId);
  return h('div', { class: 'form-field' },
    h('label', { for: controlId }, labelText),
    control,
    hint ? h('div', { class: 'form-hint', id: hintId }, hint) : null,
  );
}

export function select(options, value, onChange, placeholder) {
  const el = h('select', { class: 'select' });
  if (placeholder) el.append(h('option', { value: '' }, placeholder));
  for (const opt of options) {
    const [v, label] = Array.isArray(opt) ? opt : [opt, opt];
    el.append(h('option', { value: v, selected: String(v) === String(value) }, label));
  }
  if (onChange) el.addEventListener('change', () => onChange(el.value));
  return el;
}

export function modal(title, body, footer) {
  const trigger = document.activeElement;
  const heading = `dialog-${++fieldNumber}`;
  const dialog = h('dialog', { class: 'modal demo-dialog', 'aria-labelledby': heading },
    h('h2', { class: 'modal__head', id: heading }, title),
    h('div', { class: 'modal__body' }, body),
    h('div', { class: 'modal__foot' }, footer,
      h('button', { type: 'button', class: 'btn', onclick: () => dialog.close() }, '取消')));
  dialog.addEventListener('close', () => {
    dialog.remove();
    if (trigger?.isConnected) trigger.focus();
  }, { once: true });
  document.body.append(dialog);
  dialog.showModal();
  return dialog;
}
