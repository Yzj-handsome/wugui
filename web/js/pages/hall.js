import { api } from '../api.js?v=20261208-cloud1';
import { h, field, select, emptyState } from '../ui.js?v=20261208-cloud1';
import { state, goLogin } from '../app.js?v=20261208-cloud1';
import { claimLabels, claimProgress, itemLabels } from '../demo-ui.js?v=20261208-cloud1';

export async function renderHall(main, { signal }) {
  const body = h('div', { class: 'wrap' }, h('h1', {}, '办事大厅'));
  main.append(h('section', { class: 'section' }, body));
  if (!state.user) {
    body.append(emptyState(state.meta.demo ? '进入演示后查看进度' : '登录后查看进度', '这里汇总当前账号的发布、认领和反馈。',
      h('button', { class: 'btn btn--primary', onclick: () => goLogin() }, state.meta.demo ? '选择演示身份' : '登录')));
    return;
  }

  const records = h('div', { class: 'stack' });
  const list = h('div', { class: 'hall-list' });
  const paging = h('div', { class: 'row row--wrap' });
  let offset = 0;
  let seq = 0;
  const status = select([['', '全部发布状态'], ...Object.entries(itemLabels)], '', () => { offset = 0; load(); });
  body.append(h('div', { class: 'row row--wrap' },
    h('a', { class: 'btn btn--primary', href: '#/post' }, state.meta.demo ? '发布演示线索' : '发布线索'),
    h('a', { class: 'btn', href: '#/demands' }, '我的寻物需求'),
    state.user.role === 'desk' ? h('a', { class: 'btn', href: '#/admin' }, '服务点工作台') : null),
  h('section', { class: 'panel stack demo-section' }, h('h2', {}, '我的发布'), field('发布状态', status), list, paging), records);

  function row(title, label, href, detail) {
    const props = { class: 'hall-item' };
    return h(href ? 'a' : 'div', href ? { ...props, href } : props,
      h('div', { class: 'hall-item__body' }, title, detail), h('span', { class: 'chip' }, label));
  }

  async function load() {
    const request = ++seq;
    try {
      const data = await api.items({ mine: true, status: status.value, limit: 10, offset }, signal);
      if (signal.aborted || request !== seq) return;
      list.replaceChildren(...data.items.map((item) => row(
        (item.kind === 'lost' ? '失物 · ' : '拾物 · ') + item.title, itemLabels[item.status],
        item.status === 'withdrawn' ? null : '#/items/' + item.id)));
      if (!data.items.length) list.append(h('p', { class: 'muted' }, '当前没有符合条件的发布。'));
      paging.replaceChildren();
      if (offset > 0) paging.append(h('button', { class: 'btn', onclick: () => { offset -= 10; load(); } }, '上一页'));
      if (offset + data.items.length < data.total) paging.append(h('button', { class: 'btn', onclick: () => { offset += 10; load(); } }, '下一页'));
    } catch (error) {
      if (!signal.aborted && request === seq) list.replaceChildren(emptyState('发布记录读取失败', error.message, h('button', { class: 'btn', onclick: load }, '重试')));
    }
  }

  const [claims, reports] = await Promise.all([api.claims(), api.reports(), load()]);
  if (signal.aborted) return;
  function claimRows(items) {
    return h('div', { class: 'hall-list' }, ...items.map((claim) =>
      row(claim.item.title, claimLabels[claim.status], '#/claims/' + claim.claim_id, claimProgress(claim))));
  }
  if (claims.incoming.length) records.append(h('section', { class: 'panel stack demo-section' }, h('h2', {}, '待我处理'), claimRows(claims.incoming)));
  records.append(h('section', { class: 'panel stack demo-section' }, h('h2', {}, '我的认领'),
    claims.claims.length ? claimRows(claims.claims) : h('p', { class: 'muted' }, '暂无认领。')),
  h('section', { class: 'panel stack' }, h('h2', {}, '举报与争议'),
    reports.reports.filter((report) => report.owner === state.user.id).length ?
      h('div', { class: 'hall-list' }, ...reports.reports.filter((report) => report.owner === state.user.id)
        .map((report) => row(report.detail, report.status === 'closed' ? '已处理' : '待处理'))) :
      h('p', { class: 'muted' }, '暂无反馈。')));
}
