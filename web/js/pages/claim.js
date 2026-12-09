import { api } from '../api.js?v=20261208-cloud1';
import { h, field, emptyState, toast } from '../ui.js?v=20261208-cloud1';
import { goLogin, state, refreshUnread } from '../app.js?v=20261208-cloud1';
import { claimLabels, claimProgress, photoPicker, reportDialog, runAction } from '../demo-ui.js?v=20261208-cloud1';

export async function renderClaim(main, { params, signal }) {
  const id = params[0];
  const demo = state.meta.demo;
  const wrap = h('div', { class: 'wrap wrap--tight' });
  main.append(h('section', { class: 'section' }, wrap));
  if (!state.user) {
    wrap.append(emptyState(demo ? '进入演示后查看认领' : '登录后查看认领', '查看你的认领和交接状态。',
      h('button', { class: 'btn btn--primary', onclick: () => goLogin() }, demo ? '选择演示身份' : '登录')));
    return;
  }
  try { draw(await api.claim(id)); }
  catch (error) {
    if (error.status !== 404) throw error;
    wrap.append(emptyState('找不到这次认领', error.message, h('a', { href: '#/hall', class: 'btn' }, '返回办事大厅')));
  }

  function action(label, callback, style = '') {
    const button = h('button', { type: 'button', class: 'btn ' + style, onclick: () => runAction(button, callback) }, label);
    return button;
  }
  async function advance(result) {
    await refreshUnread();
    if (!signal.aborted) draw(result, true);
  }

  function draw(claim, focus = false) {
    if (signal.aborted) return;
    const heading = h('h1', { tabindex: '-1' }, '认领进度 · ' + claimLabels[claim.status]);
    const statusText = {
      verifying: demo ? '请用合成资料完成演练。' : '请提供能证明物品归属的特征。',
      pending_review: '申请已保存，等待发布者或服务点处理。',
      needs_details: '审核方需要更多信息来核对这件物品。',
      handover: demo ? '请在本地演示中由拾主或服务点核对交接码。' : '请在领取物品时当面出示交接码。',
      closed: '这次交接已经完成。',
      rejected: '没有通过核对。可返回线索发起新的申请。',
      cancelled: '这次申请已取消。',
      expired: claim.can_reschedule ? '交接码已过期。可请审核人重新安排领取。' : '交接码已过期。',
    };
    wrap.replaceChildren(h('div', { class: 'row row--wrap' },
      h('a', { href: '#/hall', class: 'btn' }, '办事大厅'),
      h('a', { href: '#/items/' + claim.item_id, class: 'btn' }, '查看线索')),
    heading, h('p', { class: 'muted', role: 'status' }, statusText[claim.status]),
    h('div', { class: 'panel stack' }, h('h2', {}, claim.item.title), h('p', {}, '申请身份：' + claim.claimant.nickname), claimProgress(claim)));

    if (claim.needs_offline) wrap.append(h('p', { class: 'form-note' }, '此物品由服务点审核和交接。'));
    if (['verifying', 'needs_details'].includes(claim.status) && claim.is_claimant) wrap.append(questionForm(claim));
    if (claim.can_review) wrap.append(h('div', { class: 'panel stack demo-section' },
      h('h2', {}, demo ? '审核合成申请' : '审核认领申请'),
      ...(claim.answers || []).map((answer) => {
        const question = [...claim.questions, claim.extra_question].find((q) => q?.id === answer.question_id);
        return h('div', {}, h('p', { class: 'strong' }, question?.text), h('p', {}, answer.answer));
      }),
      claim.evidence_count ? h('p', {}, '佐证图片 ' + claim.evidence_count + ' 张') : null,
      ...(claim.evidence_images || []).map((src, i) => h('img', { src, class: 'evidence-image', alt: '认领佐证 ' + (i + 1) })),
      h('div', { class: 'row row--wrap' },
        action(demo ? '通过演示审核' : '通过审核', async () => advance(await api.reviewClaim(id, true)), 'btn--primary'),
        action(demo ? '拒绝演示申请' : '拒绝申请', async () => advance(await api.reviewClaim(id, false)))),
      claim.can_request_details ? supplementForm() : null));
    if (claim.status === 'handover') wrap.append(handover(claim));
    if (claim.can_reschedule) wrap.append(h('div', { class: 'row row--wrap demo-section' },
      action('申请重新安排领取', async () => advance(await api.rescheduleHandover(id)), 'btn--primary')));
    if (claim.can_cancel) wrap.append(h('div', { class: 'row row--wrap demo-section' },
      action('取消认领', async () => {
        if (confirm('确定取消这次认领？')) await advance(await api.cancelClaim(id));
      })));
    if (claim.status === 'closed' && Date.now() - Date.parse(claim.closed_at) <= 172800000) {
      wrap.append(h('div', { class: 'row demo-section' },
        h('button', { class: 'btn', onclick: () => reportDialog(claim.item_id, id) }, '提交交接争议')));
    }
    if (focus) heading.focus();
  }

  function questionForm(claim) {
    const supplement = claim.status === 'needs_details';
    const questions = supplement ? [claim.extra_question] : claim.questions;
    const inputs = questions.map((q) => {
      if (q.type !== 'choice') {
        const text = h('textarea', { required: true, maxlength: 120, class: 'textarea' });
        return { get: () => text.value, view: field(q.text, text) };
      }
      const name = 'question-' + q.id;
      const options = q.options.map((value) => h('input', { type: 'radio', name, value, required: true }));
      return { get: () => options.find((input) => input.checked)?.value || '',
        view: h('fieldset', { class: 'question-set' }, h('legend', {}, q.text),
          ...options.map((input, index) => h('label', { class: 'row' }, input, q.options[index]))) };
    });
    const evidence = [];
    const photos = photoPicker(evidence, 2, { signal, label: demo ? '选择合成佐证' : '选择认领佐证',
      hint: '最多 2 张。图片仅在审核期间向审核人展示，请遮盖无关的个人资料。' });
    const submit = h('button', { type: 'submit', class: 'btn btn--primary' }, supplement ? '提交补充材料' : '提交认领材料');
    return h('form', { class: 'panel stack demo-section', onsubmit: (e) => {
      e.preventDefault();
      runAction(submit, async () => {
        if (photos.isBusy()) throw new Error('请等待图片完成。');
        const answers = questions.map((q, index) => ({ question_id: q.id, answer: inputs[index].get() }));
        await advance(await api.answer(id, answers, evidence));
      });
    } },
    demo && questions.some((q) => q.type === 'choice') ? h('details', {},
      h('summary', {}, '查看合成题练习材料'),
      h('p', {}, '示例验证标志为蓝色三角，合成证据编号为 WG-02。也可选择其他答案查看失败流程。')) : null,
    ...inputs.map((input) => input.view), photos.element, submit);
  }

  function supplementForm() {
    const question = h('textarea', { class: 'textarea', maxlength: 120, required: true });
    const button = h('button', { class: 'btn', type: 'submit' }, '发送补充请求');
    return h('details', { class: 'post-extra' }, h('summary', {}, '请失主补充一个物品特征'),
      h('form', { class: 'stack', onsubmit: (event) => {
        event.preventDefault();
        runAction(button, async () => advance(await api.requestClaimDetails(id, question.value)));
      } }, field('补充问题', question, '例如：请描述充电盒内侧的标记。'), button));
  }

  function handover(claim) {
    const code = h('input', { class: 'input', inputmode: 'numeric', pattern: '[0-9]{6}', maxlength: 6, required: true, autocomplete: 'off' });
    const submit = h('button', { class: 'btn btn--primary', type: 'submit' }, demo ? '核销演示交接码' : '核对并归还');
    return h('div', { class: 'panel stack demo-section' },
      h('p', {}, '有效期截至 ' + new Intl.DateTimeFormat('zh-CN', { timeZone: 'Asia/Shanghai', dateStyle: 'short', timeStyle: 'short' })
        .format(new Date(claim.handover_expires_at)) + '（北京时间）'),
      claim.pickup_point ? h('p', {}, '领取地点：' + claim.pickup_point) : null,
      claim.handover_code ? h('div', { class: 'code-box' },
        h('div', {}, h('div', {}, demo ? '本次演示交接码' : '本次交接码'), h('output', { class: 'code-box__code' }, claim.handover_code)),
        action(demo ? '重新生成演示码' : '重新生成交接码', async () => advance(await api.regenerateCode(id)))) : null,
      claim.can_handover ? h('form', { class: 'stack', onsubmit: (e) => {
        e.preventDefault();
        runAction(submit, async () => advance(await api.handover(id, code.value)));
      } }, field('失主出示的 6 位码', code), submit) : null,
      !claim.handover_code && !claim.can_handover ? h('p', {}, '交接码由认领者查看。') : null);
  }
}
