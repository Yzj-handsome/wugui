import { api } from '../api.js?v=20261208-cloud1';
import { h, field, select, matchCard, emptyState, toast } from '../ui.js?v=20261208-cloud1';
import { state, goLogin } from '../app.js?v=20261208-cloud1';
import { reviewableMatch, runAction } from '../demo-ui.js?v=20261208-cloud1';
import { placePicker } from '../places-picker.js?v=20261208-cloud1';
import { homeMap } from './map.js?v=20261208-cloud1';

const examples = { lost: ['黑色蓝牙耳机', '深色保温杯', '校园卡'], found: ['耳机', '钥匙', '蓝色水杯'] };
const limit = 9;

export async function renderHome(main, { signal }) {
  const meta = state.meta;
  let kind = 'lost';
  let query = '';
  let offset = 0;
  let request;
  let candidateMatches = [];
  let criteria = null;
  let matching = false;
  const stops = [];

  const results = h('div', { class: 'cards' });
  const summary = h('p', { role: 'status', class: 'results__meta' });
  const resultsHead = h('h2', { tabindex: '-1' });
  const pagination = h('div', { class: 'row row--wrap' });
  const save = h('button', { class: 'btn', type: 'button', hidden: true, onclick: () => runAction(save, async () => {
    if (!criteria) return;
    if (!state.user) {
      try { sessionStorage.setItem('wugui-pending-search', JSON.stringify(criteria)); } catch {}
      goLogin();
      return;
    }
    await api.createDemand(criteria);
    toast('已保存。匹配到新线索时会收到站内提醒。', 'ok');
    location.hash = '#/demands';
  }) }, '保存寻物需求并提醒我');
  const kindPicker = select([['lost', '丢失物品，找拾物'], ['found', '捡到物品，找失主']], kind, (value) => {
    kind = value; recall.hidden = kind !== 'lost'; offset = 0; drawExamples(); load();
  });
  const phrase = h('input', { class: 'input', maxlength: 120, placeholder: '例如：黑色蓝牙耳机' });
  const button = h('button', { type: 'submit', class: 'btn btn--primary' }, '搜索线索');
  const reset = h('button', { type: 'button', class: 'btn', onclick: () => {
    phrase.value = ''; query = ''; offset = 0; load();
  } }, '清空关键词');
  const cancel = h('button', { type: 'button', class: 'btn btn--ghost', hidden: true, onclick: () => {
    request?.abort(); finish(); summary.textContent = '已取消搜索。';
  } }, '取消搜索');
  const exampleBox = h('div', { class: 'row row--wrap' });
  function drawExamples() {
    exampleBox.replaceChildren(...examples[kind].map((text) => h('button', {
      class: 'chip', type: 'button', onclick: () => { phrase.value = text; query = text; offset = 0; load(true); },
    }, text)));
  }
  drawExamples();

  const changed = () => { offset = 0; load(); };
  const days = select([['', '不限时间'], ['1', '最近 24 小时'], ['7', '最近 7 天'], ['30', '最近 30 天'], ['custom', '自定义日期']], '', () => {
    dateFields.hidden = days.value !== 'custom'; changed();
  });
  const from = h('input', { class: 'input', type: 'date', onchange: changed });
  const until = h('input', { class: 'input', type: 'date', onchange: changed });
  const dateFields = h('div', { class: 'stack', hidden: true }, field('开始日期', from), field('结束日期', until));
  const places = meta.locations.filter((place) => place.parent);
  const recallRows = h('div', { class: 'stack' });
  const addStop = h('button', { class: 'btn btn--sm', type: 'button', onclick: () => drawStop() }, '再加一个地点');
  const recall = h('details', { class: 'recall-search' }, h('summary', {}, '按去过的地点与时段回忆'),
    h('p', { class: 'muted small' }, '按到访顺序填写。时段选填，地点之间按「任一符合」搜索。'), recallRows, addStop);
  function drawStop(initial = {}) {
    if (stops.length >= 5) return;
    const picker = placePicker(places, '曾去过的地点', '选择地点', initial.location || '');
    const location = picker.control;
    const from = h('input', { class: 'input', type: 'datetime-local', value: initial.from?.slice(0, 16) });
    const to = h('input', { class: 'input', type: 'datetime-local', value: initial.to?.slice(0, 16) });
    const heading = h('legend', {}, '地点 ' + (stops.length + 1));
    const stop = { location, from, to, heading };
    const row = h('fieldset', { class: 'recall-stop' }, heading,
      picker.element, field('到访开始时间', from), field('到访结束时间', to),
      h('button', { class: 'btn btn--sm', type: 'button', onclick: () => {
        stops.splice(stops.indexOf(stop), 1);
        stops.forEach((value, index) => { value.heading.textContent = '地点 ' + (index + 1); });
        row.remove(); addStop.disabled = false; addStop.focus();
      } }, '移除此地点'));
    stops.push(stop);
    recallRows.append(row);
    addStop.disabled = stops.length >= 5;
  }
  const radius = select([['', '仅此地点'], ['300', '300 米内'], ['1000', '1 公里内'], ['3000', '3 公里内']], '', changed);
  const radiusField = field('搜索范围', radius, '有已核对坐标的地点支持范围搜索。');
  radiusField.hidden = true;
  const placeField = placePicker(places, '校园地点', '全部地点', '', (value) => {
    radius.value = ''; radiusField.hidden = !meta.radiusLocations.includes(value); changed();
  });
  const place = placeField.control;
  const category = select([['', '全部类别'], ...Object.keys(meta.categories).map((key) => [key, key])], '', changed);
  const onlyHigh = h('input', { type: 'checkbox', onchange: changed });
  const highLabel = h('label', { class: 'row', hidden: true }, onlyHigh, '只看高度相似');
  const showExcluded = h('input', { type: 'checkbox', onchange: () => { offset = 0; renderMatches(); } });
  const excludedLabel = h('label', { class: 'row', hidden: true }, showExcluded, '显示已排除的线索');
  const filters = h('aside', { class: 'panel stack', 'aria-label': '筛选线索' }, h('h2', {}, '筛选线索'),
    field('发生时间', days), dateFields, placeField.element, radiusField, field('物品类别', category), highLabel, excludedLabel);

  const hero = h('section', { class: 'section' }, h('div', { class: 'wrap' },
    h('div', { class: 'hero hero--with-map' }, h('div', { class: 'hero__copy' },
      h('h1', { class: 'hero__title' }, '失物引力'),
      h('p', { class: 'hero__desc' }, '按物品、地点和时间寻找校园线索。'),
      h('div', { class: 'row row--wrap home-post-actions' },
        h('a', { class: 'btn btn--primary', href: '#/post/lost' }, '丢失物品'),
        h('a', { class: 'btn', href: '#/post/found' }, '捡到物品')),
      h('form', { class: 'composer stack', onsubmit: (e) => {
        e.preventDefault();
        query = phrase.value.trim(); offset = 0; load(true);
      }, onkeydown: (e) => { if (e.key === 'Enter' && e.isComposing) e.preventDefault(); } },
      field('我要找', kindPicker), field('物品关键词', phrase),
      recall, h('div', { class: 'row row--wrap' }, button, reset, cancel), exampleBox)),
    homeMap(signal, Boolean(state.user) || state.meta.demo))));
  main.append(hero, h('section', { class: 'section' }, h('div', { class: 'wrap layout' },
    filters, h('div', { class: 'stack' }, resultsHead, summary, save, results, pagination))));

  function finish() {
    cancel.hidden = true; button.disabled = false;
    results.removeAttribute('aria-busy');
  }

  function drawPage(items, total) {
    const source = candidateMatches;
    results.replaceChildren(...items.map((match) => matching ? reviewableMatch(match, (review) => {
      match.review = review;
      if (source !== candidateMatches || signal.aborted || !matching) return;
      renderMatches();
      const replacement = [...results.querySelectorAll('.reviewable-match')].find((card) => card.querySelector('.card')?.dataset.id === match.id);
      (replacement?.querySelector('button') || resultsHead).focus({ preventScroll: true });
    }) : matchCard(match)));
    if (!items.length) results.append(emptyState('没有符合条件的线索', '可以调整筛选条件，或保存需求等待新线索。',
      h('a', { class: 'btn', href: '#/post' }, '发布线索')));
    pagination.replaceChildren();
    const changePage = (delta) => {
      offset += delta;
      if (matching) { renderMatches(); resultsHead.focus(); } else load(true);
    };
    if (offset > 0) pagination.append(h('button', { class: 'btn', onclick: () => changePage(-limit) }, '上一页'));
    if (offset + items.length < total) pagination.append(h('button', { class: 'btn', onclick: () => changePage(limit) }, '下一页'));
  }

  function renderMatches() {
    const excluded = candidateMatches.filter((match) => match.review === 'excluded').length;
    excludedLabel.hidden = excluded === 0;
    const matches = candidateMatches.filter((match) => (!onlyHigh.checked || match.tier === 'high') &&
      (showExcluded.checked || match.review !== 'excluded'));
    matches.sort((a, b) => Number(b.review === 'possible') - Number(a.review === 'possible'));
    offset = Math.min(offset, Math.max(0, Math.ceil(matches.length / limit) - 1) * limit);
    summary.textContent = matches.length + ' 条关键词候选' + (excluded && !showExcluded.checked ? ' · 已隐藏 ' + excluded + ' 条' : '');
    drawPage(matches.slice(offset, offset + limit), matches.length);
  }

  async function load(focus = false) {
    if (!state.user && !state.meta.demo) { goLogin(); return; }
    request?.abort();
    const pending = new AbortController();
    request = pending;
    const combined = pending.signal;
    highLabel.hidden = true;
    save.hidden = true;
    criteria = null;
    excludedLabel.hidden = true;
    candidateMatches = [];
    const filter = { category_l1: category.value, location: place.value, radius: radius.value };
    if (days.value === 'custom') {
      if (from.value && until.value && from.value > until.value) {
        finish();
        summary.textContent = '开始日期不能晚于结束日期。';
        results.replaceChildren();
        pagination.replaceChildren();
        return;
      }
      filter.date_from = from.value; filter.date_to = until.value;
    } else filter.days = days.value;
    if (kind === 'lost') {
      const incomplete = stops.find((stop) => (!stop.location.value && (stop.from.value || stop.to.value)) ||
        (stop.to.value && (!stop.from.value || stop.to.value < stop.from.value)));
      if (incomplete) {
        finish();
        summary.textContent = '请为时段选择地点，并核对到访开始与结束时间。';
        results.replaceChildren(); pagination.replaceChildren();
        (incomplete.location.value ? incomplete.from : incomplete.location).focus();
        return;
      }
    }
    const windows = kind === 'lost' ? stops.filter((stop) => stop.location.value).map((stop) => ({
      location: stop.location.value, from: stop.from.value, to: stop.to.value,
    })) : [];
    matching = Boolean(query || windows.length || kind === 'lost' && category.value);
    highLabel.hidden = !matching;
    button.disabled = true; cancel.hidden = false;
    results.setAttribute('aria-busy', 'true');
    resultsHead.textContent = matching ? '搜索结果' : kind === 'lost' ? '校园里的拾物线索' : '校园里的遗失线索';
    summary.textContent = '正在查找…';
    try {
      if (matching) {
        const options = { kind, text: query, filters: filter, recall: windows };
        const data = await api.preview(options, combined);
        if (combined.aborted) return;
        criteria = options;
        save.hidden = kind !== 'lost';
        candidateMatches = data.matches;
        renderMatches();
      } else {
        const data = await api.items({ ...filter, near: radius.value ? place.value : '', kind: kind === 'lost' ? 'found' : 'lost', limit, offset }, combined);
        if (combined.aborted) return;
        summary.textContent = data.total + ' 条线索';
        drawPage(data.items.map((item) => ({ item })), data.total);
      }
      if (focus) resultsHead.focus();
    } catch (error) {
      if (!combined.aborted) {
        summary.textContent = error.message;
        results.replaceChildren(emptyState('暂时无法加载线索', '当前关键词和筛选条件仍保留。', h('button', { class: 'btn', onclick: () => load() }, '重试')));
        pagination.replaceChildren();
      }
    } finally { if (request === pending && !signal.aborted) finish(); }
  }

  signal.addEventListener('abort', () => request?.abort(), { once: true });
  try {
    const saved = JSON.parse(sessionStorage.getItem('wugui-pending-search') || 'null');
    if (state.user && saved) {
      sessionStorage.removeItem('wugui-pending-search');
      query = phrase.value = saved.text || '';
      const filter = saved.filters || {};
      category.value = filter.category_l1 || '';
      place.value = filter.location || '';
      radius.value = filter.radius || '';
      radiusField.hidden = !meta.radiusLocations.includes(place.value);
      days.value = filter.date_from || filter.date_to ? 'custom' : filter.days || '';
      dateFields.hidden = days.value !== 'custom';
      from.value = filter.date_from || ''; until.value = filter.date_to || '';
      for (const stop of saved.recall || []) drawStop(stop);
      recall.open = stops.length > 0;
    }
  } catch {}
  if (!state.meta.demo && !state.user) {
    resultsHead.textContent='校园线索';
    results.replaceChildren(emptyState('登录后查看校园线索','使用同一个账号，可以在手机和电脑继续认领。',
      h('button',{class:'btn btn--primary',onclick:()=>goLogin()},'登录 / 注册')));
  } else await load();
}
