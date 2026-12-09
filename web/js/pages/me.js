import { api } from '../api.js?v=20261208-cloud1';
import { h, emptyState, toast } from '../ui.js?v=20261208-cloud1';
import { state, goLogin, DRAFT_KEY } from '../app.js?v=20261208-cloud1';
import { download, runAction } from '../demo-ui.js?v=20261208-cloud1';
import { drafts } from '../drafts.js?v=20261208-cloud1';

export async function clearDeviceDrafts(owner) {
  await Promise.all(['general', 'lost', 'found'].map(async (kind) => {
    const key = [owner, DRAFT_KEY, kind].join(':');
    const backup = owner === 'demo' ? DRAFT_KEY + (kind === 'general' ? '' : '-' + kind) : key;
    try { sessionStorage.removeItem(backup); } catch {}
    await drafts.remove(key);
  }));
}

export function renderMe(main) {
  const demo = state.meta.demo;
  const wrap = h('div', { class: 'wrap wrap--tight' }, h('h1', {}, demo ? '我的演示资料' : '我的资料'));
  main.append(h('section', { class: 'section' }, wrap));
  if (!state.user) {
    wrap.append(emptyState(demo ? '尚未选择演示身份' : '尚未登录', '', h('button', { class: 'btn', onclick: () => goLogin() }, demo ? '选择演示身份' : '登录')));
    return;
  }
  if (!demo) {
    const clear = h('button', { class: 'btn', onclick: () => runAction(clear, async () => {
      if (!confirm('清除此设备上的未发布草稿？')) return;
      await clearDeviceDrafts(state.user.id);
      try { localStorage.removeItem('wugui-recent-location-names'); } catch {}
      toast('此设备的未发布草稿和最近地点已清除。', 'ok');
    }) }, '清除此设备的草稿和最近地点');
    wrap.append(h('div', { class: 'panel stack' }, h('h2', {}, state.user.nickname),
      h('p', {}, state.user.role === 'desk' ? '服务点账号' : '校园试点成员'),
      h('p', {}, '同一账号可在不同设备查看自己的发布、申请、消息与寻物需求。未发布草稿保存在当前设备。'),
      h('div', { class: 'row row--wrap' }, h('a', { href: '#/hall', class: 'btn' }, '我的发布与认领'),
        h('a', { href: '#/demands', class: 'btn' }, '我的寻物需求'), clear)));
    return;
  }
  wrap.append(h('div', { class: 'panel stack' }, h('h2', {}, state.user.nickname),
    h('p', {}, '此身份仅用于当前浏览器中的合成流程。'),
    h('div', { class: 'row row--wrap' },
      h('a', { href: '#/hall', class: 'btn' }, '我的发布与认领'),
      h('a', { href: '#/karma', class: 'btn' }, '演示积分'),
      h('a', { href: '#/guide', class: 'btn' }, '导出与清除本地数据'),
      h('button', { class: 'btn', onclick: () => goLogin() }, '切换演示身份'))));
}

export function renderGuide(main) {
  if (!state.meta.demo) {
    main.append(h('section', { class: 'section' }, h('div', { class: 'wrap wrap--tight stack' }, h('h1', {}, '使用与隐私说明'),
      h('section', { class: 'panel stack' }, h('h2', {}, '从线索到归还'),
        h('p', {}, '通过物品详情发起认领。核对通过后，领取时向发布人或服务点当面出示交接码。证件和已入库物品由服务点处理。'),
        h('h2', {}, '资料可见范围'),
        h('p', {}, '试点成员可浏览发布的线索。平台限制认领材料、会话与寻物需求的可见范围。请省略联系方式、完整证件号码和其他与找回物品无关的信息。'),
        h('p', {}, '同一账号可跨设备查看已保存的记录。草稿及最近地点存在当前设备，可从「我的资料」清除。打开失物地图时，浏览器会向高德请求底图。'),
        h('a', { href: '#/me', class: 'btn' }, '我的资料')))));
    return;
  }
  const exportData = h('button', { class: 'btn', onclick: () => runAction(exportData, async () => {
    const data = await api.exportDemo();
    download(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }), 'wugui-demo-records.json');
    toast('演示记录已导出。');
  }) }, '导出本机演示记录');
  const clear = h('button', { class: 'btn btn--danger', onclick: () => runAction(clear, async () => {
    if (!confirm('删除当前浏览器中的演示发布、认领、对话、通知、积分和反馈？删除后无法恢复。')) return;
    await api.resetDemo();
    await clearDeviceDrafts('demo').catch(() => {});
    try { localStorage.removeItem('wugui-recent-location-names'); } catch {}
    window.location.reload();
  }) }, '清除本机演示记录');
  main.append(h('section', { class: 'section' }, h('div', { class: 'wrap wrap--tight' },
    h('h1', {}, '使用与隐私说明'),
    h('div', { class: 'panel stack' },
      h('h2', {}, '用合成资料练习归还'),
      h('ol', {},
        h('li', {}, '以演示拾主发布一条拾物，或使用「白色蓝牙耳机」预置例子。'),
        h('li', {}, '切换至演示失主，从线索详情发起认领，按页面提示提交合成答案。'),
        h('li', {}, '切换至发布线索的拾主或演示服务点审核，再由失主查看交接码。'),
        h('li', {}, '切回拾主或演示服务点核销，并在办事大厅查看状态。')),
      h('p', {}, '搜索使用关键词和类别规则。照片仅用于展示或人工演练。现实中的拾物请通过学校公布的正式渠道处理。'),
      h('h2', {}, '浏览器中保存的数据'),
      h('p', {}, '身份保存在当前标签页。发布、合成图片、对话、通知、认领和反馈保存在当前浏览器。同一网站的演示身份共用这份数据，关闭浏览器后仍可能保留。请勿输入真实资料或上传真实图像。'),
      h('p', {}, '打开失物地图时，浏览器会向高德请求底图瓦片。'),
      h('div', { class: 'row row--wrap' }, exportData, clear)))));
}
