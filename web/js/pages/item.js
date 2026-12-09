import { api } from '../api.js?v=20261208-cloud1';
import { h, emptyState, toast } from '../ui.js?v=20261208-cloud1';
import { goLogin, state, rerender } from '../app.js?v=20261208-cloud1';
import { claimLabels, claimProgress, download, itemLabels, reportDialog, reviewableMatch, runAction } from '../demo-ui.js?v=20261208-cloud1';

async function poster(item) {
  const canvas = document.createElement('canvas');
  canvas.width = 900;
  canvas.height = 1100;
  const context = canvas.getContext('2d');
  context.fillStyle = '#f4f8fd';
  context.fillRect(0, 0, 900, 1100);
  context.fillStyle = '#15396c';
  context.font = 'bold 36px sans-serif';
  context.fillText(state.meta.demo ? '智寻 · 合成线索演示' : '智寻 · 校园失物招领', 60, 105);
  function lines(text, top, size, maximum) {
    context.font = size + 'px sans-serif';
    let line = '', count = 0, y = top;
    for (const char of Array.from(text)) {
      if (char === '\n' || context.measureText(line + char).width > 780) {
        context.fillText(line, 60, y);
        line = ''; y += size + 16;
        if (++count >= maximum) return;
      }
      if (char !== '\n') line += char;
    }
    if (line) context.fillText(line, 60, y);
  }
  lines(item.title, 190, 48, 2);
  lines((item.kind === 'found' ? '拾物' : '失物') + ' · ' + (item.location || '地点未填'), 330, 30, 2);
  lines(item.occurred_text || '时间未填', 440, 30, 1);
  lines(item.canonical_desc || '', 515, 28, 6);
  lines('本海报仅用于本地演练。真实物品请联系所在校区的正式失物招领渠道。', 990, 23, 2);
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!blob) throw new Error('无法生成图片。');
  download(blob, 'wugui-demo-poster.png');
}

export async function renderItem(main, { params, signal }) {
  const id = params[0];
  const wrap = h('div', { class: 'wrap wrap--narrow' });
  main.append(h('section', { class: 'section' }, wrap));
  let item;
  try { item = await api.item(id); }
  catch (error) {
    if (error.status !== 404 && error.status !== 410) throw error;
    wrap.append(emptyState(error.status === 410 ? '线索已撤回' : '找不到这条线索', error.message,
      h('a', { href: '#/', class: 'btn' }, '回到搜索')));
    return;
  }
  if (signal.aborted) return;
  const demo = state.meta.demo;
  const isOwner = state.user?.id === item.owner_id;
  const mayReview = item.kind === 'found' && (isOwner || state.user?.role === 'desk');
  const active = ['active', 'claiming'].includes(item.status);
  const link = (path, text) => h('a', { href: path, class: 'btn' }, text);
  const button = (text, callback, extraClass = '') => {
    const action = h('button', { class: 'btn ' + extraClass, type: 'button', onclick: () => runAction(action, callback) }, text);
    return action;
  };
  const actions = h('div', { class: 'row row--wrap' });
  if (active && !isOwner && item.kind === 'found') actions.append(button(item.sensitive || item.in_custody ? '申请服务点核对' : demo ? '发起演示认领' : '发起认领', async () => {
    if (!state.user) { goLogin(); return; }
    const claim = await api.createClaim(id);
    location.hash = '#/claims/' + claim.claim_id;
  }, 'btn--primary'));
  if (active && !isOwner && !item.sensitive) actions.append(button('联系发布者', async () => {
    if (!state.user) { goLogin(); return; }
    const conv = await api.openConversation(id);
    location.hash = '#/inbox/' + conv.id;
  }));
  if (item.can_edit) {
    actions.append(link('#/post/' + id, '编辑信息'));
  }
  if (item.can_edit && (demo || !item.in_custody)) {
    actions.append(button(item.kind === 'lost' ? '标记已找回' : '标记已结束', async () => {
      if (!confirm('结束后，这条线索会从公开搜索中移除。确定继续？')) return;
      await api.closeItem(id);
      await rerender();
    }));
    actions.append(button('撤回线索', async () => {
      if (!confirm('撤回后会从公开搜索移除，并清除展示图和说明。确定继续？')) return;
      await api.deleteItem(id);
      toast('线索已撤回。', 'ok');
      location.hash = '#/hall';
    }, 'btn--danger'));
  }
  if (active && !item.sensitive) actions.append(button(demo ? '下载演示海报' : '下载线索海报', () => poster(item)));
  actions.append(h('button', { type: 'button', class: 'btn', onclick: () => reportDialog(id) }, '举报线索'));

  const gallery = h('div', { class: 'gallery demo-gallery' }, ...(item.images || []).filter((image) => image.role === 'display')
    .map((image) => h('figure', {}, h('img', { src: image.url, alt: item.title, loading: 'lazy' }), h('figcaption', {}, demo ? '公开合成展示图' : '线索展示图'))));
  const facts = [
    ['物品类型', item.kind === 'found' ? '拾物' : '失物'], ['状态', itemLabels[item.status] || item.status],
    ['类别', [item.category_l1, item.category_l2].filter(Boolean).join(' / ')], ['颜色', item.colors?.join('、')],
    ['材质', item.attrs?.material], ['发布者', item.attrs?.owner?.nickname],
    ['地点', item.location], ['楼层', item.floor && (item.floor.startsWith('B') ? item.floor : item.floor + ' 楼')],
    ['发生时间', item.occurred_text], ['物品配置', item.item_detail],
  ];
  wrap.append(link('#/', '返回搜索'),
    h('h1', {}, item.title),
    h('div', { class: 'panel stack' },
      h('dl', { class: 'kv' }, ...facts.filter(([name, value]) => value || !['楼层', '物品配置'].includes(name))
        .flatMap(([name, value]) => [h('dt', {}, name), h('dd', {}, value || '未填写')])),
      item.sensitive ? h('p', { class: 'form-note' }, '此类物品由服务点核对和交接。公开视图仅展示物品类别、学部和日期。') : null,
      item.in_custody ? h('p', { class: 'form-note' }, item.custody_point ? '物品由「' + item.custody_point + '」保管，请在审核通过后前往。' :
        '物品已由服务点保管。通过审核后可在认领页查看领取地点。') : null,
      h('p', {}, item.canonical_desc), item.public_marks?.length ? h('p', {}, '公开特征：' + item.public_marks.join('、')) : null,
      !item.sensitive ? gallery : null, actions));
  if (mayReview) {
    const result = await api.itemClaims(id);
    if (!signal.aborted) wrap.append(h('section', { class: 'panel stack demo-section' }, h('h2', {}, '认领申请'),
      result.claims.length ? h('div', { class: 'hall-list' }, ...result.claims.map((claim) =>
        h('a', { href: '#/claims/' + claim.claim_id, class: 'hall-item' },
          h('span', { class: 'hall-item__body' }, claim.claimant.nickname, claimProgress(claim)), h('span', { class: 'chip' }, claimLabels[claim.status]))))
        : h('p', { class: 'muted' }, '暂无申请。')));
  }
  if (active) {
    const result = await api.itemMatches(id).catch(() => null);
    if (result?.matches.length && !signal.aborted) {
      const cards = h('div', { class: 'cards' });
      const showExcluded = h('input', { type: 'checkbox', onchange: draw });
      const filter = h('label', { class: 'row' }, showExcluded, '显示已排除的线索');
      function draw() {
        filter.hidden = !result.matches.some((match) => match.review === 'excluded');
        cards.replaceChildren(...result.matches.filter((match) => showExcluded.checked || match.review !== 'excluded')
          .slice(0, 3).map((match) => reviewableMatch(match, (review) => { match.review = review; draw(); })));
      }
      draw();
      wrap.append(h('section', { class: 'demo-section stack' }, h('h2', {}, demo ? '相关演示线索' : '相关线索'), filter, cards));
    }
  }
}
