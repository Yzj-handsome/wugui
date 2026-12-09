import { api } from '../api.js?v=20261208-cloud1';
import { h, field, select, toast, matchCard } from '../ui.js?v=20261208-cloud1';
import { DRAFT_KEY, goLogin, state, refreshUnread } from '../app.js?v=20261208-cloud1';
import { eventWindow } from '../demo-search.js?v=20261208-cloud1';
import { photoPicker, runAction } from '../demo-ui.js?v=20261208-cloud1';
import { detailChoices, isSensitive, publicFields, quickTimes, quickWindow } from '../item-fields.js?v=20261208-cloud1';
import { placePicker } from '../places-picker.js?v=20261208-cloud1';
import { drafts } from '../drafts.js?v=20261208-cloud1';

function campusInput(iso) {
  if (!iso) return '';
  if (!/(?:Z|[+-]\d\d:\d\d)$/i.test(iso)) return iso.slice(0, 16);
  return new Date(Date.parse(iso) + 8 * 3600000).toISOString().slice(0, 16);
}

const pairs = (values) => values.map((value) => [value, value]);
const valuesFrom = (value) => value.split(/[,，、\n]+/).map((text) => text.trim()).filter(Boolean);

export async function renderPost(main, { params, signal }) {
  const [shortcut, editId] = params;
  const demo = state.meta.demo;
  const draftKey = [state.user && !demo ? state.user.id : 'demo', DRAFT_KEY, shortcut || 'general'].join(':');
  const backupKey = demo ? (shortcut ? DRAFT_KEY + '-' + shortcut : DRAFT_KEY) : draftKey;
  const existing = editId ? await api.item(editId) : null;
  if (existing && !state.user) {
    main.append(h('div', { class: 'wrap section' }, h('button', { class: 'btn', onclick: () => goLogin() }, '进入演示后编辑')));
    return;
  }
  if (existing && !existing.can_edit) throw new Error('这条线索当前不可编辑。');
  const categories = state.meta.categories || {};
  const locations = state.meta.locations.filter((place) => place.parent);
  const images = (existing?.images || []).map((image) => image.url);
  let form = {
    kind: existing?.kind || shortcut || 'lost', title: existing?.title || '', note: existing?.raw_text || '',
    category: existing?.category_l1 || '', subcategory: existing?.category_l2 || '',
    material: existing?.attrs?.material || '', colors: existing?.colors?.join('、') || '',
    marks: existing?.public_marks?.join('、') || '', location: existing?.location || '',
    floor: existing?.floor || '', when: campusInput(existing?.occurred_from), whenEnd: campusInput(existing?.occurred_to),
    detail: existing?.item_detail || '', matchAlerts: existing?.match_alerts !== false,
  };
  const draftStatus = h('p', { class: 'form-hint', role: 'status' });
  const useDraft = !editId && (demo || state.user);
  let recovered = false;
  if (useDraft) {
    let cached;
    try { cached = JSON.parse(sessionStorage.getItem(backupKey) || 'null'); } catch {}
    try {
      const [fields, photos] = await Promise.all([drafts.get(draftKey), drafts.get(draftKey + ':images')]);
      cached ||= fields;
      if (Array.isArray(photos)) images.push(...photos.slice(0, 3));
    } catch {}
    form = { ...form, ...cached };
    recovered = Boolean(cached || images.length);
  }
  if (signal.aborted) return;
  function saveDraft(withImages = false) {
    if (!useDraft) return;
    let backupSaved = false;
    if (!withImages) try { sessionStorage.setItem(backupKey, JSON.stringify(form)); backupSaved = true; } catch {}
    const saved = withImages ? drafts.put(draftKey + ':images', [...images]) : drafts.put(draftKey, { ...form });
    return saved.catch(() => {
      draftStatus.textContent = withImages ? '此浏览器未能保存图片草稿，请在离开前发布。' :
        backupSaved ? '草稿已保存在当前标签页。' : '此浏览器未能保存草稿，请在离开前发布。';
    });
  }
  async function clearDraft() {
    if (!useDraft) return;
    try { sessionStorage.removeItem(backupKey); } catch {}
    await drafts.remove(draftKey).catch(() => {});
  }
  const sensitive = () => isSensitive({ category_l1: form.category, category_l2: form.subcategory });
  const stamp = (value) => value ? value + ':00+08:00' : null;

  const stage = h('div', { class: 'stack' });
  const wrap = h('div', { class: 'wrap wrap--narrow' }, h('h1', {}, editId ? (demo ? '编辑演示线索' : '编辑线索') :
    shortcut === 'found' ? '发布拾物线索' : shortcut === 'lost' ? '发布失物线索' : demo ? '发布演示线索' : '发布线索'), stage);
  main.append(h('section', { class: 'section' }, wrap));
  const textField = (key, attrs, tag = 'input') => h(tag, {
    class: tag === 'textarea' ? 'textarea' : 'input', value: form[key],
    oninput: (e) => { form[key] = e.target.value; saveDraft(); }, ...attrs,
  });

  function drawForm(focus = false) {
    const detailBox = h('div', { hidden: true });
    const privacy = h('p', { class: 'form-note', role: 'status', hidden: true },
      '此类线索公开物品类别、学部和日期。楼层、时间细节与描述仅向发布者及服务点显示。认领由服务点核对。');
    const title = textField('title', { required: true, maxlength: 36, placeholder: '例如：绿色折叠雨伞' });
    const titleField = field('物品标题', title);
    const optionalContent = h('div', { class: 'stack' });
    const more = h('details', { class: 'post-extra', open: Boolean(form.colors || form.material || form.marks) },
      h('summary', {}, '更多物品特征'), optionalContent);
    const noteField = field('公开物品描述', textField('note', { maxlength: 400 }, 'textarea'));
    const noteLabel = noteField.querySelector('label');
    const photoSection = h('div');
    const categoryFields = () => {
      const rules = detailChoices[form.subcategory];
      detailBox.hidden = !rules;
      detailBox.replaceChildren(...(rules ? [field(rules.label, select([['', '不确定'], ...pairs(rules.options)], form.detail, (value) => {
        form.detail = value; saveDraft();
      }), sensitive() ? '仅用于服务点核对。' : undefined)] : []));
      privacy.hidden = !sensitive();
      titleField.hidden = sensitive();
      title.required = !sensitive();
      photoSection.hidden = sensitive() && images.length === 0;
      more.hidden = sensitive();
      noteLabel.textContent = sensitive() ? '给服务点的说明（选填）' : '公开物品描述';
    };
    const category = select([['', '选择类别'], ...pairs(Object.keys(categories))], form.category, (value) => {
      form.category = value; form.subcategory = ''; form.detail = ''; saveDraft(); drawSubcategory(); categoryFields();
    });
    const subcategoryBox = h('div');
    function drawSubcategory() {
      subcategoryBox.replaceChildren(field('二级类别', select([['', '请选择'], ...pairs(categories[form.category] || [])], form.subcategory, (value) => {
        form.subcategory = value; form.detail = ''; saveDraft(); categoryFields();
      })));
    }
    drawSubcategory();
    const kind = select([['lost', '丢失物品'], ['found', '捡到物品']], form.kind, (value) => {
      form.kind = value; saveDraft();
    });
    kind.disabled = Boolean(editId || shortcut);
    const photo = photoPicker(images, 3, {
      label: demo ? '选择合成展示图' : '选择展示图片', signal,
      hint: demo ? '最多 3 张公开合成图。若切换为敏感类别，请移除照片。' : '最多 3 张。请避开个人信息，并保留认领核对所需的私密特征。',
      onChange: () => { if (!photo.isBusy()) { categoryFields(); saveDraft(true); } },
    });
    photoSection.append(photo.element);
    const floor = select([['', '未填写'], ...Array.from({ length: 20 }, (_, i) => [String(i + 1), (i + 1) + ' 楼']),
      ...['B1', 'B2', 'B3'].map((b) => [b, b])], form.floor, (value) => { form.floor = value; saveDraft(); });
    floor.disabled = !form.location;
    const place = placePicker(locations, '校园地点', '未填写', form.location, (value) => {
      if (form.location !== value) { floor.value = ''; form.floor = ''; }
      form.location = value; floor.disabled = !value; saveDraft();
    }, { remember: true });
    const when = textField('when', { type: 'datetime-local' });
    const whenEnd = textField('whenEnd', { type: 'datetime-local' });
    const time = select([['', '自填时间或留空'], ...quickTimes], '', (value) => {
      if (!value) return;
      const range = quickWindow(value);
      if (!range) { toast('该时段尚未开始，请改选。', 'err'); time.value = ''; return; }
      [form.when, form.whenEnd] = range;
      when.value = form.when; whenEnd.value = form.whenEnd; saveDraft();
    });
    for (const input of [when, whenEnd]) input.addEventListener('input', () => { time.value = ''; });
    const matchAlerts = h('input', { type: 'checkbox', checked: form.matchAlerts,
      onchange: (event) => { form.matchAlerts = event.target.checked; saveDraft(); } });
    optionalContent.append(h('div', { class: 'form-grid' },
      field('颜色', textField('colors', { maxlength: 75 }), '多个颜色用顿号分隔。'),
      field('材质', textField('material', { maxlength: 40 }))),
    field('公开特征', textField('marks', { maxlength: 240 }), '请省略联系方式和认领验证细节。'));
    categoryFields();
    const next = h('button', { type: 'submit', class: 'btn btn--primary' }, '预览发布');
    const fill = h('button', { type: 'button', class: 'btn', onclick: () => runAction(fill, async () => {
      if (!form.title.trim() && !form.note.trim()) throw new Error('请先填写标题或描述。');
      if (photo.isBusy()) throw new Error('请等待图片处理完成。');
      const { parsed } = await api.preview({ kind: form.kind, text: [form.title, form.note].join(' ') }, signal);
      if (!form.category && parsed.draft.category_l1) {
        form.category = parsed.draft.category_l1; form.subcategory = parsed.draft.category_l2;
      }
      if (!form.colors && parsed.draft.colors?.length) form.colors = parsed.draft.colors.map((color) => color.name).join('、');
      saveDraft();
      drawForm(true);
      toast('已用文字尝试补全，请核对类别和颜色。');
    }) }, '从文字补全空项');

    stage.replaceChildren(h('form', { class: 'panel stack post-form', onsubmit: (event) => {
      event.preventDefault();
      if (photo.isBusy()) { toast('请等待图片处理完成。', 'err'); return; }
      if (form.when && Date.parse(form.when + '+08:00') > Date.now()) { toast('发生时间不能晚于当前时间。', 'err'); return; }
      if (form.whenEnd && (!form.when || form.whenEnd < form.when || Date.parse(form.whenEnd + '+08:00') > Date.now())) {
        toast('请填写有效的开始及结束时间。', 'err'); return;
      }
      if (sensitive() && images.length) {
        toast(form.category === '证件卡片' ? '请先移除证件类照片。' : '请先移除敏感物品照片。', 'err');
        return;
      }
      drawPreview();
    } },
    privacy,
    h('div', { class: 'form-grid' },
      field('线索类型', kind), titleField, field('一级类别', category), subcategoryBox, detailBox,
      place.element, field('楼层（选填）', floor), field('快速选时段', time),
      field('发生时间', when, '北京时间。只填此项代表一个时间点。'), field('结束时间（选填）', whenEnd)),
    noteField,
    more,
    photoSection,
    useDraft ? h('p', { class: 'form-note' }, recovered ? '已恢复此设备上的草稿。' : '未发布的文字和图片会自动保存到此设备。') : null,
    draftStatus,
    h('label', { class: 'row' }, matchAlerts, '有新的相关线索时提醒我'),
    h('div', { class: 'row row--wrap' }, fill, next)));
    if (focus) title.focus();
  }

  function drawPreview() {
    const draft = {
      title: form.title.trim() || form.subcategory || form.category,
      category_l1: form.category, category_l2: form.subcategory, colors: valuesFrom(form.colors),
      canonical_desc: form.note, public_marks: valuesFrom(form.marks), item_detail: form.detail,
      location: form.location, floor: form.floor, occurred_from: stamp(form.when), occurred_to: stamp(form.whenEnd),
    };
    const view = publicFields(draft);
    const confirm = h('button', { class: 'btn btn--primary', onclick: () => runAction(confirm, async () => {
      if (!state.user) {
        saveDraft();
        toast(demo ? '进入演示后可恢复本机草稿。' : '请登录后发布。');
        goLogin();
        return;
      }
      const payload = {
        version: existing?.version, kind: form.kind, text: form.note, material: form.material,
        location_name: form.location, floor: form.floor, occurred_from: draft.occurred_from, occurred_to: draft.occurred_to,
        item_detail: form.detail, match_alerts: form.matchAlerts,
        public_marks: valuesFrom(form.marks), image_keys: [...images],
        overrides: { title: draft.title, category_l1: form.category, category_l2: form.subcategory, colors: draft.colors },
      };
      if (!editId) {
        form.submissionId ||= crypto.randomUUID();
        payload.submission_id = form.submissionId;
        await saveDraft();
        if (signal.aborted) return;
      }
      const result = editId ? await api.updateItem(editId, payload) : await api.createItem(payload);
      await clearDraft();
      await refreshUnread();
      if (!signal.aborted) {
        if (result.replayed) toast('这份草稿已提交，可在原线索中继续编辑。', 'ok');
        drawDone(result.item);
      }
    }) }, editId ? '保存修改' : '确认发布');
    const heading = h('h2', { tabindex: '-1' }, '核对公开内容');
    stage.replaceChildren(h('div', { class: 'panel stack' }, heading,
      h('h3', {}, view.title),
      h('p', {}, [form.kind === 'lost' ? '失物' : '拾物', view.category_l1, view.category_l2, view.colors.join('、'), view.item_detail].filter(Boolean).join(' · ')),
      h('p', {}, [view.location || '地点未填', view.floor && (view.floor.startsWith('B') ? view.floor : view.floor + ' 楼'),
        eventWindow(view.occurred_from, view.occurred_to, sensitive()) || '时间未填'].filter(Boolean).join(' · ')),
      h('p', {}, view.canonical_desc), view.public_marks.length ? h('p', {}, '公开特征：' + view.public_marks.join('、')) : null,
      !sensitive() ? h('div', { class: 'gallery demo-gallery' }, ...images.map((src, i) => h('img', { src, alt: '预览图 ' + (i + 1) }))) : null,
      h('div', { class: 'row row--wrap' }, h('button', { class: 'btn', onclick: () => drawForm(true) }, '返回修改'), confirm)));
    heading.focus();
  }

  async function drawDone(item) {
    const heading = h('h2', { tabindex: '-1' }, editId ? '修改已保存' : demo ? '已保存演示线索' : '线索已发布');
    const matches = h('div', { class: 'cards' });
    stage.replaceChildren(h('div', { class: 'panel stack' }, heading, h('p', {}, item.title),
      h('p', { class: 'muted' }, demo ? '这条记录保存在当前浏览器，可在办事大厅继续处理。' : '可在办事大厅查看进度和处理认领。'),
      h('div', { class: 'row row--wrap' },
        h('a', { href: '#/items/' + item.id, class: 'btn' }, '查看详情'),
        h('a', { href: '#/hall', class: 'btn' }, '去办事大厅'))), matches);
    heading.focus();
    const result = await api.itemMatches(item.id).catch(() => null);
    if (result?.matches.length && !signal.aborted) {
      matches.append(...result.matches.slice(0, 3).map((match) => matchCard(match)));
    }
  }

  if (!signal.aborted) drawForm();
}
