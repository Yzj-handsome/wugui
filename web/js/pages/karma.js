import { api } from '../api.js?v=20261208-cloud1';
import { h, emptyState, toast } from '../ui.js?v=20261208-cloud1';
import { state, goLogin, rerender } from '../app.js?v=20261208-cloud1';
import { runAction } from '../demo-ui.js?v=20261208-cloud1';
import { eventTime } from '../demo-search.js?v=20261208-cloud1';

export async function renderKarma(main, { signal }) {
  const wrap = h('div', { class: 'wrap wrap--narrow' }, h('h1', {}, '演示积分'));
  main.append(h('section', { class: 'section' }, wrap));
  if (!state.user) {
    wrap.append(emptyState('进入演示后查看积分', '', h('button', { class: 'btn', onclick: () => goLogin() }, '选择演示身份')));
    return;
  }
  const data = await api.karma();
  if (signal.aborted) return;
  wrap.append(h('p', { class: 'muted' }, '积分随本地演示流程变化。奖励仅用于演练。'),
    h('div', { class: 'panel stack' },
      h('p', { class: 'strong', role: 'status' }, '可用 ' + data.points + ' 分'),
      h('p', {}, '累计获得 ' + data.earned + ' 分 · 已兑换 ' + data.spent + ' 分'),
      ...data.catalog.map((reward) => {
        const button = h('button', { class: 'btn', disabled: reward.redeemed || data.points < reward.cost,
          onclick: () => runAction(button, async () => {
            await api.redeem(reward.id);
            toast('演示奖励已兑换。', 'ok');
            await rerender();
          }) }, reward.redeemed ? '已兑换' : data.points < reward.cost ? '积分不足' : '兑换演示奖励');
        return h('div', { class: 'row row--wrap' }, h('span', {}, reward.title + ' · ' + reward.cost + ' 分'), button);
      })),
    h('section', { class: 'panel stack demo-section' }, h('h2', {}, '积分流水'),
      data.entries.length ? h('ul', {}, ...data.entries.map((entry) => h('li', {},
        eventTime(entry.date) + ' · ' + entry.label + ' · ' + (entry.amount > 0 ? '+' : '') + entry.amount))) :
        h('p', { class: 'muted' }, '暂无积分记录。')));
}
