import { api, compressImage } from './api.js?v=20261208-cloud1';
import { h, field, matchCard, modal, toast } from './ui.js?v=20261208-cloud1';
import { goLogin, state } from './app.js?v=20261208-cloud1';
import { eventTime } from './demo-search.js?v=20261208-cloud1';

export const itemLabels = { active: '在架', claiming: '认领中', closed: '已结束', withdrawn: '已撤回' };
export const claimLabels = { verifying: '待作答', pending_review: '待审核', needs_details: '待补充', handover: '待交接', closed: '已归还', rejected: '未通过', cancelled: '已取消', expired: '已过期' };

export function claimProgress(claim) {
  const handler = claim.needs_offline ? '服务点' : '拾主或服务点';
  const [next, owner] = {
    verifying: [claim.is_claimant ? '提交认领材料' : '等失主提交认领材料', '失主'],
    pending_review: [claim.can_review ? '核对并审核认领材料' : '等' + handler + '审核', handler],
    needs_details: [claim.is_claimant ? '请补充一个物品特征' : '等失主补充一个物品特征', '失主'],
    handover: [claim.can_handover ? '核对失主出示的交接码' : claim.is_claimant ?
      (claim.needs_offline ? '带交接码到服务点领取' : '与拾主或服务点核对交接码') : '等服务点核对交接码', handler],
  }[claim.status] || [];
  const updated = claim.updated_at || claim.created_at;
  const minutes = Math.max(0, Math.floor((Date.now() - Date.parse(updated)) / 60000));
  const age = minutes < 1 ? '刚刚' : minutes < 60 ? minutes + ' 分钟前' :
    minutes < 1440 ? Math.floor(minutes / 60) + ' 小时前' : Math.floor(minutes / 1440) + ' 天前';
  return h('div', { class: 'claim-progress' },
    next ? h('strong', {}, next) : null,
    owner ? h('span', { class: 'small muted' }, '当前处理方 · ' + owner) : null,
    updated ? h('time', { datetime: updated, title: eventTime(updated), class: 'small muted' }, age + '更新') : null);
}

export function reviewableMatch(match, onChange) {
  const action = (label, review, pressed) => {
    const button = h('button', { type: 'button', class: 'btn btn--sm', 'aria-pressed': pressed,
      onclick: () => runAction(button, async () => {
        const result = await api.markMatch(match.id, review, match.context);
        onChange(result.review);
      }) }, label);
    return button;
  };
  const excluded = match.review === 'excluded';
  const possible = match.review === 'possible';
  return h('article', { class: 'reviewable-match' }, matchCard(match),
    h('div', { class: 'row row--wrap match-actions' }, excluded ? action('恢复线索', null) : [
      action(possible ? '取消标记' : match.item.kind === 'found' ? '可能是我的' : '可能是失主', possible ? null : 'possible', String(possible)),
      action('排除', 'excluded'),
    ]));
}

export async function runAction(button, action) {
  if (button.disabled) return;
  button.disabled = true;
  try { return await action(); }
  catch (error) { toast(error.message, 'err'); return undefined; }
  finally { button.disabled = false; }
}

export function photoPicker(images, limit, { label, hint, signal, onChange = () => {} }) {
  let loading = false;
  const thumbnails = h('div', { class: 'thumb-row' });
  const input = h('input', { type: 'file', accept: 'image/jpeg,image/png,image/webp', multiple: true, hidden: true });
  const choice = h('button', { type: 'button', class: 'btn dropzone', onclick: () => input.click() }, label);
  const notice = h('p', { role: 'status', class: 'small muted' });
  function draw() {
    thumbnails.replaceChildren(...images.map((src, index) => h('div', { class: 'thumb' },
      h('img', { src, alt: `已选图片 ${index + 1}` }),
      h('button', { type: 'button', 'aria-label': `删除图片 ${index + 1}`, onclick: () => {
        images.splice(index, 1); draw(); onChange();
      } }, '×'))));
    choice.disabled = loading || images.length >= limit;
    notice.textContent = loading ? '正在处理图片…' : `${images.length} / ${limit} 张`;
  }
  async function add(files) {
    if (loading || !files.length || signal?.aborted) return;
    const remaining = limit - images.length;
    if (files.length > remaining) toast(`最多 ${limit} 张，多出的文件未添加。`, 'err');
    loading = true;
    draw(); onChange();
    for (const file of Array.from(files).slice(0, remaining)) {
      try {
        const url = await compressImage(file);
        if (!signal?.aborted) images.push(url);
      } catch (error) { if (!signal?.aborted) toast(error.message, 'err'); }
    }
    loading = false;
    if (!signal?.aborted) { draw(); onChange(); }
  }
  input.addEventListener('change', () => { const files = Array.from(input.files); input.value = ''; add(files); });
  const element = h('div', {}, choice, input, h('p', { class: 'form-hint' }, hint), notice, thumbnails);
  element.addEventListener('dragover', (event) => event.preventDefault());
  element.addEventListener('drop', (event) => { event.preventDefault(); add(event.dataTransfer.files); });
  draw();
  return { element, isBusy: () => loading };
}

export function reportDialog(itemId, claimId) {
  if (!state.user) { goLogin(); return; }
  const label = claimId ? '提交交接争议' : '举报线索或对话';
  const detail = h('textarea', { required: true, class: 'textarea', maxlength: 240 });
  const button = h('button', { class: 'btn btn--primary', type: 'submit' }, state.meta.demo ? '提交本地反馈' : '提交反馈');
  const form = h('form', { class: 'stack', onsubmit: (event) => {
    event.preventDefault();
    runAction(button, async () => {
      await api.report(itemId, detail.value, claimId);
      dialog.close();
      toast('反馈已保存，可在办事大厅查看。', 'ok');
    });
  } }, field('说明', detail, state.meta.demo ? '只填写合成内容。' : '请说明问题，并省略无关的个人信息。'), button);
  const dialog = modal(label, form);
}

export function download(blob, filename) {
  const url = URL.createObjectURL(blob);
  const anchor = h('a', { href: url, download: filename });
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
