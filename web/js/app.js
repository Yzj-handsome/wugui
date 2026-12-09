import { api } from './api.js?v=20261208-cloud1';
import { installDemo } from './demo.js?v=20261208-cloud1';
import { h, toast, emptyState } from './ui.js?v=20261208-cloud1';
import { renderHome } from './pages/home.js?v=20261208-cloud1';
import { renderPost } from './pages/post.js?v=20261208-cloud1';
import { renderItem } from './pages/item.js?v=20261208-cloud1';
import { renderClaim } from './pages/claim.js?v=20261208-cloud1';
import { renderInbox } from './pages/inbox.js?v=20261208-cloud1';
import { renderMe, renderGuide } from './pages/me.js?v=20261208-cloud1';
import { renderAdmin } from './pages/admin.js?v=20261208-cloud1';
import { renderLogin } from './pages/auth.js?v=20261208-cloud1';
import { renderHall } from './pages/hall.js?v=20261208-cloud1';
import { renderKarma } from './pages/karma.js?v=20261208-cloud1';
import { renderDemands } from './pages/demands.js?v=20261208-cloud1';

export const state = { user: null, meta: null };
export const DRAFT_KEY = 'wugui-demo-draft-v2';
const RETURN_KEY = 'wugui-demo-return-v2';
let activeRoute;
let ready = false;

const routes = [
  [/^\/?$/, 'home', renderHome],
  [/^\/post(?:\/(lost|found)|\/([\w-]+))?\/?$/, 'post', renderPost],
  [/^\/items\/([\w-]+)$/, 'home', renderItem],
  [/^\/claims\/([\w-]+)$/, 'hall', renderClaim],
  [/^\/inbox(?:\/([\w-]+))?\/?$/, 'inbox', renderInbox],
  [/^\/(?:login|register)\/?$/, '', renderLogin],
  [/^\/hall\/?$/, 'hall', renderHall],
  [/^\/demands\/?$/, 'demands', renderDemands],
  [/^\/map\/?$/, 'map', async (main, ctx) => {
    const { renderMap } = await import('./pages/map.js?v=20261208-cloud1');
    if (!ctx.signal.aborted) return renderMap(main, ctx);
  }],
  [/^\/karma\/?$/, 'karma', renderKarma],
  [/^\/me\/?$/, '', renderMe],
  [/^\/guide\/?$/, '', renderGuide],
  [/^\/admin\/?$/, '', renderAdmin],
];

export function goLogin(returnHash = location.hash) {
  const current = returnHash || '#/';
  if (!/^#\/(?:login|register)\/?$/.test(current)) {
    try { sessionStorage.setItem(RETURN_KEY, current); } catch {}
  }
  location.hash = '#/login';
}

export async function signIn(persona) {
  await api.login(persona);
  await refreshUser();
  let target = '#/';
  try {
    const saved = sessionStorage.getItem(RETURN_KEY);
    if (saved && routes.some(([pattern]) => pattern.test(saved.slice(1)))) target = saved;
    sessionStorage.removeItem(RETURN_KEY);
  } catch {}
  location.hash = target;
}

async function render({ focus = false } = {}) {
  if (!ready) return;
  activeRoute?.abort();
  activeRoute = new AbortController();
  const signal = activeRoute.signal;
  const path = location.hash.slice(1) || '/';
  const main = document.getElementById('main');
  const container = h('div');
  main.replaceChildren(container);
  const route = routes.find(([pattern]) => pattern.test(path));
  document.querySelectorAll('.nav__links a').forEach((link) => {
    const current = link.dataset.nav === route?.[1];
    link.classList.toggle('is-active', current);
    if (current) link.setAttribute('aria-current', 'page'); else link.removeAttribute('aria-current');
  });
  try {
    if (!state.meta.demo && !state.user && route && !['/', '/login','/register','/guide'].includes(path)) {
      container.append(emptyState('登录后继续','同一账号可在不同设备查看自己的发布、申请与消息。',
        h('button',{class:'btn btn--primary',onclick:()=>goLogin()},'登录 / 注册')));
    } else if (route) await route[2](container, { params: path.match(route[0]).slice(1), signal });
    else container.append(emptyState('页面不存在', '请回到首页继续。', h('a', { href: '#/', class: 'btn' }, '返回首页')));
  } catch (error) {
    if (!signal.aborted) container.replaceChildren(emptyState('页面暂时无法加载', error.message,
      h('button', { class: 'btn', onclick: () => render() }, '重试')));
  }
  if (!signal.aborted && focus) {
    window.scrollTo(0, 0);
    main.focus({ preventScroll: true });
  }
}

export function rerender() { return render(); }

function renderUser() {
  const box = document.getElementById('userBox');
  if (!state.user) {
    box.replaceChildren(h('button', { class: 'btn btn--primary btn--sm', onclick: () => goLogin() }, state.meta.demo ? '进入演示' : '登录'));
    return;
  }
  const account = h('details', { class: 'user-select' },
    h('summary', { class: 'user__btn' }, h('span', { class: 'user__name' }, state.user.nickname)),
    h('div', { class: 'user__menu' },
      h('a', { href: '#/me' }, state.meta.demo ? '我的演示资料' : '我的资料'),
      state.user.role === 'desk' ? h('a', { href: '#/admin' }, '服务点工作台') : null,
      state.meta.demo ? h('button', { onclick: () => { account.open = false; goLogin(); } }, '切换演示身份') : null,
      h('button', { onclick: async () => {
        try {
          await api.logout();
          await refreshUser();
          if (location.hash === '#/') await render(); else location.hash = '#/';
        } catch (error) { toast(error.message, 'err'); }
      } }, state.meta.demo ? '退出演示' : '退出登录')));
  box.replaceChildren(account);
}

async function refreshUser() {
  const data = await api.whoami();
  state.user = data.logged_in ? data : null;
  renderUser();
  await refreshUnread();
}

export async function refreshUnread() {
  const badge = document.getElementById('navBadge');
  const user = state.user;
  const data = user ? await api.inbox().catch(() => null) : null;
  if (state.user !== user) return;
  const total = (data?.unread || 0) + (data?.chat_unread || 0);
  badge.hidden = total === 0;
  badge.textContent = total > 9 ? '9+' : String(total);
  badge.setAttribute('aria-label', total + ' 条未读');
}

const guideLinks = [
  [/认领|交接/, '从拾物详情发起认领。发布者或服务点可审核和核销，交接进度在办事大厅查看。', '#/hall', '打开办事大厅'],
  [/发布|捡到|上传/, '在发布页填写物品信息，预览公开内容后确认发布。敏感物品由服务点核对。', '#/post', '打开发布页'],
  [/群聊|导入/, '请逐条发布自己的线索，避免公开他人的聊天内容。', '#/guide', '查看使用说明'],
  [/联系|聊天|消息/, '从线索详情打开站内对话。回复会出现在对方账号的消息中心。', '#/inbox', '打开消息中心'],
  [/搜索|找物|匹配/, '首页按关键词和类别筛选校园线索。可用「黑色耳机」试一试。', '#/', '打开搜索'],
];
let agentTrigger;
export function openAgent(prefill = '') {
  const panel = document.getElementById('agent');
  if (panel.hidden) agentTrigger = document.activeElement;
  panel.hidden = false;
  document.getElementById('agentFab').setAttribute('aria-expanded', 'true');
  const input = document.getElementById('agentInput');
  if (prefill) input.value = prefill.slice(0, input.maxLength);
  input.focus();
}

function initAgent() {
  const panel = document.getElementById('agent');
  const input = document.getElementById('agentInput');
  const body = document.getElementById('agentBody');
  const fab = document.getElementById('agentFab');
  function close() {
    panel.hidden = true;
    fab.setAttribute('aria-expanded', 'false');
    agentTrigger?.focus();
  }
  body.append(h('div', { class: 'bubble bubble--bot' }, '可以问我如何发布、查找、联系或认领。'));
  document.getElementById('agentBtn').addEventListener('click', () => openAgent());
  document.getElementById('agentClose').addEventListener('click', close);
  panel.addEventListener('keydown', (event) => { if (event.key === 'Escape') close(); });
  document.getElementById('agentForm').addEventListener('submit', (event) => {
    event.preventDefault();
    const query = input.value.trim();
    if (!query) return;
    const match = guideLinks.find(([pattern]) => pattern.test(query));
    const bubble = h('div', { class: 'bubble bubble--bot' },
      match?.[1] || '请选择发布、搜索、联系或认领相关问题。',
      match ? h('a', { href: match[2], onclick: close }, match[3]) : null);
    body.append(bubble);
    while (body.children.length > 12) body.firstElementChild.remove();
    input.value = '';
    body.scrollTop = body.scrollHeight;
  });

  let drag = null;
  let suppressClick = false;
  fab.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    const box = fab.getBoundingClientRect();
    drag = { x: e.clientX, y: e.clientY, left: box.left, top: box.top };
    suppressClick = false;
    fab.setPointerCapture(e.pointerId);
  });
  function move(x, y) {
    const left = Math.max(8, Math.min(x, innerWidth - fab.offsetWidth - 8));
    const top = Math.max(8, Math.min(y, innerHeight - fab.offsetHeight - 8));
    Object.assign(fab.style, { left: left + 'px', top: top + 'px', right: 'auto', bottom: 'auto' });
  }
  fab.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (!suppressClick && Math.abs(dx) + Math.abs(dy) < 8) return;
    suppressClick = true;
    move(drag.left + dx, drag.top + dy);
  });
  fab.addEventListener('pointerup', () => { drag = null; });
  fab.addEventListener('pointercancel', () => { drag = null; suppressClick = false; });
  fab.addEventListener('click', (e) => {
    if (suppressClick && e.detail) { suppressClick = false; return; }
    openAgent();
  });
  window.addEventListener('resize', () => {
    if (fab.style.left) move(parseFloat(fab.style.left), parseFloat(fab.style.top));
  });
}

function initTheme() {
  const button = document.getElementById('themeBtn');
  button.setAttribute('aria-pressed', String(document.documentElement.dataset.theme === 'dark'));
  button.addEventListener('click', () => {
    const dark = document.documentElement.dataset.theme !== 'dark';
    document.documentElement.dataset.theme = dark ? 'dark' : '';
    button.setAttribute('aria-pressed', String(dark));
    try { localStorage.setItem('wugui-theme', dark ? 'dark' : 'light'); } catch {}
  });
}

async function boot() {
  const mode = new URLSearchParams(location.search).get('mode');
  if (mode === 'demo') installDemo();
  try { localStorage.removeItem('wugui-demo-user'); } catch {}
  initTheme();
  initAgent();
  document.querySelector('.skip-link').addEventListener('click', (event) => {
    event.preventDefault();
    document.getElementById('main').focus();
  });
  window.addEventListener('hashchange', () => render({ focus: true }));
  window.addEventListener('storage', () => { refreshUnread(); });
  state.meta = await api.meta();
  const notice = document.querySelector('.demo-notice');
  if (!state.meta.demo) {
    notice?.replaceChildren(h('span', {}, '校园试点 · 请仅填写找回物品所需的信息。'),
      h('a', { href: '?mode=demo#/' }, '体验演示版'), h('a', { href: '#/guide' }, '使用与隐私说明'));
    document.querySelector('[data-nav="karma"]')?.setAttribute('hidden', '');
    document.querySelector('.footer__inner > div:first-child')?.replaceChildren(h('strong', {}, '智寻'), ' · 校园失物招领');
  }
  else if (mode === 'demo') notice?.replaceChildren(h('span',{},'本机演示 · 合成记录仅保存在当前浏览器。'),h('a', { href: './#/' }, '返回试点版'));
  await refreshUser();
  ready = true;
  await render();
}

boot().catch((error) => document.getElementById('main').append(emptyState('智寻暂时无法打开', error.message,
  h('button', { class: 'btn', onclick: () => location.reload() }, '重新加载'))));
