import { api } from '../api.js?v=20261208-cloud1';
import { h, emptyState } from '../ui.js?v=20261208-cloud1';
import { goLogin, state, refreshUnread } from '../app.js?v=20261208-cloud1';
import { runAction, reviewableMatch } from '../demo-ui.js?v=20261208-cloud1';
import { eventTime } from '../demo-search.js?v=20261208-cloud1';

export async function renderDemands(main, { signal }) {
  const content = h('div', { class: 'stack' });
  main.append(h('section', { class: 'section' }, h('div', { class: 'wrap stack' },
    h('h1', {}, '我的寻物需求'),
    h('p', { class: 'muted' }, '保存的地点、时段与关键词仅用于匹配。站内提醒默认持续十四天。'),
    h('a', { class: 'btn', href: '#/' }, '去搜索线索'), content)));
  if (!state.user) {
    content.append(emptyState('登录后查看寻物需求', '', h('button', { class: 'btn', onclick: () => goLogin() }, '登录')));
    return;
  }

  async function load() {
    const { demands } = await api.demands();
    if (signal.aborted) return;
    content.replaceChildren(...demands.map(demandCard));
    if (!demands.length) content.append(emptyState('还没有寻物需求', '从首页完成一次搜索，再选择「保存寻物需求并提醒我」。'));
  }

  function demandCard(demand) {
    const result = h('div', { class: 'cards' });
    const status = { active: '提醒中', completed: '已找回', expired: '已到期' }[demand.status];
    const show = h('button', { type: 'button', class: 'btn', onclick: () => runAction(show, async () => {
      const { matches } = await api.demandMatches(demand.id);
      if (signal.aborted) return;
      function draw() {
        result.replaceChildren(...matches.map((match) => reviewableMatch(match, (review) => { match.review = review; draw(); })));
        if (!matches.length) result.append(emptyState('当前没有匹配', '新线索符合条件时，提醒会进入站内消息。'));
      }
      draw();
    }) }, '查看当前匹配');
    const end = h('button', { type: 'button', class: 'btn', onclick: () => runAction(end, async () => {
      await api.completeDemand(demand.id);
      await load();
    }) }, '标记已找回');
    const remove = h('button', { type: 'button', class: 'btn', onclick: () => runAction(remove, async () => {
      if (!confirm('移除这条寻物需求及其提醒？')) return;
      await api.deleteDemand(demand.id);
      await refreshUnread();
      await load();
    }) }, '删除需求');
    const filter = demand.criteria.filters;
    return h('article', { class: 'panel stack' }, h('div', { class: 'row row--wrap' }, h('h2', {}, demand.title), h('span', { class: 'chip' }, status)),
      h('p', { class: 'muted small' }, [filter.category_l1, filter.location, filter.days && '近 ' + filter.days + ' 天',
        filter.date_from && '自 ' + filter.date_from, filter.date_to && '至 ' + filter.date_to,
        demand.status === 'active' && '提醒至 ' + eventTime(demand.expires_at)].filter(Boolean).join(' · ')),
      demand.criteria.recall.length ? h('ol', {}, ...demand.criteria.recall.map((stop) =>
        h('li', {}, [stop.location, eventTime(stop.from), eventTime(stop.to)].filter(Boolean).join(' · ')))) : null,
      h('div', { class: 'row row--wrap' }, show, demand.status === 'active' ? end : null, remove), result);
  }

  await load();
}
