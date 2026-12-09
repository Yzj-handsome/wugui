import { api } from '../api.js?v=20261208-cloud1';
import { h, emptyState, field, select, toast } from '../ui.js?v=20261208-cloud1';
import { state, goLogin, rerender } from '../app.js?v=20261208-cloud1';
import { claimLabels, runAction } from '../demo-ui.js?v=20261208-cloud1';
import { eventTime } from '../demo-search.js?v=20261208-cloud1';

const stages = { checkin: '入库', transfer: '移交', release: '领取出库' };
const day = 86400000;

export async function renderAdmin(main, { signal }) {
  const demo = state.meta.demo;
  const wrap = h('div', { class: 'wrap wrap--narrow stack' }, h('h1', {}, demo ? '演示服务点工作台' : '服务点工作台'));
  main.append(h('section', { class: 'section' }, wrap));
  if (state.user?.role !== 'desk') {
    wrap.append(emptyState(demo ? '需要演示服务点身份' : '需要服务点权限', demo ? '切换身份后可练习审核、核销交接码及处理反馈。' :
      '请使用已获服务点权限的账号。', demo || !state.user ? h('button', { class: 'btn', onclick: () => goLogin() }, demo ? '选择演示身份' : '登录') : null));
    return;
  }
  const { claims, reports, items, metrics } = await api.overview();
  if (signal.aborted) return;
  const queue = claims.filter((claim) => ['handover', 'expired', 'pending_review', 'needs_details'].includes(claim.status));
  const rank = { handover: 0, expired: 1, pending_review: 2, needs_details: 3 };
  queue.sort((a, b) => rank[a.status] - rank[b.status] ||
    Date.parse(a.status === 'handover' ? a.handover_expires_at : a.updated_at) -
    Date.parse(b.status === 'handover' ? b.handover_expires_at : b.updated_at));
  const custodyList = h('div', { class: 'stack' });
  const more = h('button', { class: 'btn', type: 'button', onclick: () => { limit += 12; drawCustody(); } }, '显示更多拾物');
  let limit = 12;
  const filter = select([['pending', '待入库'], ['held', '在库'], ['released', '已领取出库']], 'pending', () => { limit = 12; drawCustody(); });
  const last = (item) => item.custody?.at(-1);
  const held = h('span', { class: 'chip' }, '在库 ' + items.filter((item) => item.in_custody).length);

  function drawCustody() {
    const filtered = items.filter((item) => filter.value === 'held' ? item.in_custody :
      filter.value === 'released' ? last(item)?.action === 'release' : !last(item));
    filtered.sort((a, b) => String(last(b)?.at || b.created_at).localeCompare(last(a)?.at || a.created_at));
    custodyList.replaceChildren(...filtered.slice(0, limit).map(custodyCard));
    if (!filtered.length) custodyList.append(h('p', { class: 'muted' }, '当前没有符合条件的拾物。'));
    more.hidden = filtered.length <= limit;
  }

  function custodyCard(item) {
    const current = last(item);
    const action = current ? 'transfer' : 'checkin';
    const point = h('input', { class: 'input', required: true, maxlength: 80, value: current?.point });
    const slot = h('input', { class: 'input', required: true, maxlength: 40, value: current?.slot });
    const version = item.version;
    const submit = h('button', { class: 'btn btn--primary', type: 'submit' }, current ? '确认移交' : '确认入库');
    return h('article', { class: 'panel stack' },
      h('div', { class: 'row row--wrap' }, h('a', { href: '#/items/' + item.id }, item.title),
        h('span', { class: 'chip' }, current ? stages[current.action] : '待入库')),
      current ? h('details', {}, h('summary', {}, current.point + ' · 柜位 ' + current.slot),
        h('ol', {}, ...item.custody.map((entry) => h('li', {}, [stages[entry.action], entry.point, entry.slot, entry.actor, eventTime(entry.at)].join(' · '))))) : null,
      current?.action === 'release' ? null : h('details', {}, h('summary', {}, current ? '登记移交' : '登记入库'),
        h('form', { class: 'stack', onsubmit: (event) => {
          event.preventDefault();
          runAction(submit, async () => {
            const changed = await api.custody(item.id, { action, point: point.value, slot: slot.value, version });
            items[items.indexOf(item)] = changed;
            held.textContent = '在库 ' + items.filter((entry) => entry.in_custody).length;
            filter.value = 'held'; limit = 12; drawCustody(); filter.focus();
            toast(current ? '移交已登记。' : '入库已登记。', 'ok');
          });
        } }, field('服务点', point), field('柜位', slot), submit)));
  }
  drawCustody();
  wrap.append(demo ? h('p', { class: 'form-note' }, '此工作台处理本浏览器中的合成记录。') : null,
    h('div', { class: 'row row--wrap' }, h('span', { class: 'chip' }, '开放线索 ' + metrics.active),
      held, h('span', { class: 'chip' }, '已归还 ' + metrics.returned),
      h('span', { class: 'chip' }, '生效需求 ' + metrics.openDemands)),
    h('section', { class: 'panel stack' }, h('h2', {}, '认领与交接队列'),
      queue.length ? h('div', { class: 'hall-list' }, ...queue.map((claim) => {
        const expiry = Date.parse(claim.handover_expires_at);
        const time = claim.status === 'handover' ? '有效至 ' + eventTime(claim.handover_expires_at) :
          claim.status === 'expired' ? '交接码已过期' : claim.status === 'pending_review' && Date.now() - Date.parse(claim.updated_at) >= 2 * day ? '已等待超过两天' : '';
        return h('a', { class: 'hall-item row--wrap', href: '#/claims/' + claim.claim_id },
          h('span', { class: 'hall-item__body' }, h('strong', {}, claim.item.title),
            time ? h('small', { class: expiry - Date.now() < 4 * 3600000 ? 'card__difference' : 'muted' }, time) : null),
          h('span', { class: 'chip' }, claimLabels[claim.status]));
      })) : h('p', { class: 'muted' }, '暂无待办认领。')),
    h('section', { class: 'panel stack' }, h('h2', {}, '拾物保管'),
      h('p', { class: 'muted small' }, '归还时请从认领队列核销交接码，系统会同步记录领取出库。'),
      field('保管状态', filter), custodyList, more),
    h('section', { class: 'panel stack demo-section' }, h('h2', {}, '举报与争议'),
      reports.length ? h('div', { class: 'hall-list' }, ...reports.map((report) => {
        const button = h('button', { class: 'btn', onclick: () => runAction(button, async () => {
          await api.resolveReport(report.id);
          toast('已处理。');
          await rerender();
        }) }, '标为已处理');
        return h('div', { class: 'hall-item row--wrap' }, h('p', { class: 'hall-item__body' }, report.detail),
          report.status === 'closed' ? h('span', { class: 'chip' }, '已处理') : button);
      })) : h('p', { class: 'muted' }, '暂无反馈。')));
}
