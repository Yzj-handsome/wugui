import { api } from '../api.js?v=20261208-cloud1';
import { h, field, toast, emptyState } from '../ui.js?v=20261208-cloud1';
import { goLogin, state, refreshUnread } from '../app.js?v=20261208-cloud1';
import { eventTime } from '../demo-search.js?v=20261208-cloud1';
import { reportDialog, runAction } from '../demo-ui.js?v=20261208-cloud1';

export async function renderInbox(main, { params, signal }) {
  const convId = params[0];
  const wrap = h('div', { class: 'wrap wrap--narrow' }, h('h1', {}, '消息中心'));
  main.append(h('section', { class: 'section' }, wrap));
  if (!state.user) {
    wrap.append(emptyState('进入演示后查看消息', '', h('button', { class: 'btn', onclick: () => goLogin() }, '选择演示身份')));
    return;
  }
  if (convId) {
    try {
      const data = await api.conversation(convId);
      if (data.conversation.unread) {
        await api.readConversation(convId);
        await refreshUnread();
      }
      showConversation(data);
    } catch (error) {
      if (error.status !== 404) throw error;
      wrap.append(emptyState('会话不存在', error.message, h('a', { href: '#/inbox', class: 'btn' }, '回到消息中心')));
    }
    return;
  }

  const panel = h('div', { class: 'stack' });
  const notification = h('button', { class: 'btn', 'aria-pressed': 'true', onclick: () => show('notify') }, '通知');
  const chat = h('button', { class: 'btn', 'aria-pressed': 'false', onclick: () => show('chat') }, '对话');
  let sequence = 0;
  wrap.append(h('div', { class: 'row row--wrap demo-section' }, notification, chat), panel);
  async function show(tab) {
    const current = ++sequence;
    notification.setAttribute('aria-pressed', String(tab === 'notify'));
    chat.setAttribute('aria-pressed', String(tab === 'chat'));
    try {
      const data = tab === 'notify' ? await api.inbox() : await api.conversations();
      if (signal.aborted || current !== sequence) return;
      if (tab === 'chat') {
        panel.replaceChildren(h('h2', {}, '我的对话'), data.conversations.length ?
          h('div', { class: 'hall-list' }, ...data.conversations.map((conv) => h('a', {
            class: 'hall-item', href: '#/inbox/' + conv.id,
          }, h('div', { class: 'hall-item__body' },
            h('strong', {}, conv.item.title + ' · ' + conv.other.nickname),
            h('p', { class: 'muted' }, conv.last_message || '还没有消息')),
          conv.unread ? h('span', { class: 'chip' }, conv.unread + ' 条未读') : null))) :
          emptyState('还没有对话', '从物品详情联系其他演示身份。'));
        return;
      }
      const all = h('button', { class: 'btn', disabled: !data.unread, onclick: () => runAction(all, async () => {
        await api.markRead();
        await refreshUnread();
        await show('notify');
      }) }, '全部标为已读');
      panel.replaceChildren(h('div', { class: 'row row--wrap' }, h('h2', {}, state.meta.demo ? '站内演示通知' : '站内通知'),
        h('span', { role: 'status' }, data.unread + ' 条未读'), all));
      panel.append(data.items.length ? h('div', { class: 'stack' }, ...data.items.map((entry) => {
        const read = h('button', { class: 'btn btn--sm', onclick: () => runAction(read, async () => {
          await api.markRead(entry.id); await refreshUnread(); await show('notify');
        }) }, '标为已读');
        const href = entry.claim_id ? '#/claims/' + entry.claim_id : '#/items/' + entry.item_id;
        return h('article', { class: 'msg' + (entry.read ? '' : ' is-unread') }, h('div', { class: 'grow' },
          h('h3', {}, entry.title), h('p', {}, entry.body),
          h('div', { class: 'row row--wrap' }, h('a', { href, class: 'btn btn--sm' }, '查看记录'),
            entry.demand_id ? h('a', { href: '#/demands', class: 'btn btn--sm' }, '管理寻物需求') : null,
            entry.read ? null : read, h('time', { class: 'muted', datetime: entry.created_at }, eventTime(entry.created_at)))));
      })) : emptyState('暂无通知', '匹配与认领状态变更会保存在这里。'));
    } catch (error) {
      if (!signal.aborted && current === sequence) panel.replaceChildren(emptyState('消息暂时无法读取', error.message,
        h('button', { class: 'btn', onclick: () => show(tab) }, '重试')));
    }
  }
  await show('notify');

  function showConversation(data, focus = false) {
    if (signal.aborted) return;
    const conv = data.conversation;
    const input = h('input', { class: 'input', maxlength: 400, required: true, autocomplete: 'off' });
    const send = h('button', { class: 'btn btn--primary', type: 'submit' }, '发送');
    const history = h('div', { class: 'chat-body', role: 'log', 'aria-label': '会话记录' },
      ...data.messages.map((msg) => h('div', { class: 'bubble-row' + (msg.mine ? ' is-mine' : '') },
        h('div', { class: 'bubble bubble--chat' }, h('p', {}, msg.body), h('time', { class: 'small muted', datetime: msg.created_at }, eventTime(msg.created_at))))));
    if (!data.messages.length) history.append(h('p', { class: 'muted' }, '还没有消息。'));
    const block = h('button', { class: 'btn', onclick: () => runAction(block, async () => {
      await api.blockConversation(conv.id, !conv.blocked);
      showConversation(await api.conversation(conv.id));
    }) }, conv.blocked ? '解除拉黑' : '拉黑此演示身份');
    wrap.replaceChildren(h('a', { class: 'btn', href: '#/inbox' }, '回到消息中心'),
      h('h1', {}, '与' + conv.other.nickname + '对话'),
      h('p', {}, h('a', { href: '#/items/' + conv.item.id }, '关于「' + conv.item.title + '」')),
      h('div', { class: 'panel stack' }, history,
        conv.blocked || conv.unavailable ? h('p', { class: 'form-note' }, conv.blocked ? '你已拉黑此身份，消息发送已暂停。' : '线索已撤回。') :
          h('form', { class: 'stack', onsubmit: (e) => {
            e.preventDefault();
            runAction(send, async () => {
              await api.sendMessage(conv.id, input.value);
              const text = await api.conversation(conv.id);
              showConversation(text, true);
              toast('消息已保存在当前浏览器。');
            });
          }, onkeydown: (e) => { if (e.key === 'Enter' && e.isComposing) e.preventDefault(); } },
          field('新消息', input, '请勿发送真实联系方式或个人信息。'), send),
        h('div', { class: 'row row--wrap' }, block, h('button', { class: 'btn', onclick: () => reportDialog(conv.item.id) }, '举报对话'))));
    history.scrollTop = history.scrollHeight;
    if (focus) input.focus();
  }
}
