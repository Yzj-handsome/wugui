import fixtures from '../demo-data.js?v=20261208-cloud1';
import { eventWindow, filtersFor, mapData, preview, searchContext, timestamp } from './demo-search.js?v=20261208-cloud1';
import { detailChoices, isSensitive, publicFields } from './item-fields.js?v=20261208-cloud1';
import { campusPin } from './campus-places.js?v=20261208-cloud1';

const STORAGE = 'wugui-demo-state-v2';
const SESSION = 'wugui-demo-persona-v2';
const DAY = 86400000;
const people = {
  student: { id: 'student', nickname: '演示失主', role: 'student' },
  finder: { id: 'finder', nickname: '演示拾主', role: 'student' },
  desk: { id: 'desk', nickname: '演示服务点', role: 'desk' },
};
const demoItem = '9d078baa-98a9-44e5-adb5-3ef83202c4a3';
const sampleRecords = Object.fromEntries(fixtures.records.map((item) => [item.id, { ...item, owner_id: item.kind === 'found' ? 'desk' : 'sample' }]));
const displayName = (id) => people[id]?.nickname || (id?.startsWith('user-') ? '校园用户 ' + id.slice(-5).toUpperCase() : '演示发布者');
const now = () => new Date().toISOString();
const id = () => crypto.randomUUID();
const list = (obj) => Object.values(obj);
const response = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const ok = () => ({ ok: true, demo: true });

function fail(status, message) {
  throw Object.assign(new Error(message), { status });
}

export function initialState(live = false) {
  return { live, items: {}, claims: {}, conversations: {}, notifications: [], reports: [], entries: [], blocks: {},
    match_reviews: {}, demands: {} };
}

function storeRead() {
  const initial = initialState();
  let saved;
  try { saved = localStorage.getItem(STORAGE); } catch { return initial; }
  if (!saved) return initial;
  try { return { ...initial, ...JSON.parse(saved) }; }
  catch { fail(503, '本地演示记录无法读取。请在隐私说明中清除演示数据后再试。'); }
}

function actor() {
  try {
    const persona = sessionStorage.getItem(SESSION);
    return Object.hasOwn(people, persona) ? people[persona] : null;
  } catch { return null; }
}

function session(person) {
  try {
    if (person) sessionStorage.setItem(SESSION, person.id);
    else sessionStorage.removeItem(SESSION);
  } catch { fail(503, '浏览器限制了会话存储，无法进入演示身份。'); }
}

function signedIn(person) {
  if (!person) fail(401, '请先登录。');
  return person.id;
}

function validateText(value, limit, label, required = false) {
  if (value != null && typeof value !== 'string') fail(422, `${label}格式不正确。`);
  const text = (value || '').trim();
  if (text.length > limit || required && !text) fail(422, `${label}${required ? '必填，且' : ''}最多 ${limit} 个字符。`);
  return text;
}

function photoList(values, limit, existing = []) {
  if (values == null) return [];
  if (!Array.isArray(values) || values.length > limit || values.some((v) =>
    typeof v !== 'string' || v.length > 260000 || !existing.includes(v) && !/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(v))) {
    fail(422, '图片格式、数量或大小不符合演示要求。');
  }
  return values;
}

function records(db) {
  return db.live ? list(db.items) : Object.values({ ...sampleRecords, ...db.items });
}

function getItem(db, itemId) {
  if (Object.hasOwn(db.items, itemId)) return db.items[itemId];
  if (!db.live && Object.hasOwn(sampleRecords, itemId)) return sampleRecords[itemId];
  fail(404, '这条线索不存在。');
}

function itemView(item, privateView = false) {
  const { version, match_alerts, custody, submission_id, ...view } = privateView ? item : publicFields(item);
  const sensitive = isSensitive(item);
  const current = item.custody?.at(-1);
  const inCustody = Boolean(current && current.action !== 'release');
  return { ...view, sensitive, custody: privateView ? custody : undefined, in_custody: inCustody,
    custody_point: inCustody && (privateView || !sensitive) ? current.point : undefined,
    match_alerts: privateView ? match_alerts !== false : undefined,
    occurred_text: eventWindow(view.occurred_from, view.occurred_to, sensitive && !privateView),
    attrs: { ...view.attrs, owner: { nickname: sensitive && !privateView ? '已隐藏' : displayName(item.owner_id) } } };
}

function matchesFor(db, person, options) {
  const context = options.context || searchContext(options.kind, options.text, options.filters, options.recall);
  const reviews = db.match_reviews[person?.id || 'guest']?.[context] || {};
  const result = preview(records(db).map((record) => itemView(record)), options);
  return { ...result, matches: result.matches.map((match) => ({ ...match, context, review: reviews[match.id] || null })) };
}

function relatedMatches(db, person, item) {
  const reference = itemView(item);
  const text = [reference.title, reference.raw_text, ...(reference.colors || []).map((color) => color + '色')].join(' ');
  return matchesFor(db, person, { kind: item.kind, text, reference, context: 'item:' + item.id });
}

function notify(db, to, item, title, body, type, claimId = null, eventKey = null, demand = null) {
  if (eventKey && db.notifications.some((entry) => entry.to === to && entry.event_key === eventKey)) return;
  db.notifications.unshift({ id: id(), to, item_id: item.id, title, body, event_type: type, claim_id: claimId,
    event_key: eventKey, demand_id: demand, created_at: now(), read: false });
}

const knownLocation = (name) => fixtures.meta.locations.some((place) => place.name === name);

function searchOptions(body) {
  const kind = body.kind === 'found' ? 'found' : 'lost';
  const text = validateText(body.text, 160, '关键词');
  const filters = {};
  for (const key of ['category_l1', 'location', 'radius', 'days', 'date_from', 'date_to']) {
    const value = body.filters?.[key];
    if (value !== undefined && value !== null && value !== '') filters[key] = validateText(String(value), 80, '筛选条件');
  }
  if (filters.location && !knownLocation(filters.location)) fail(422, '请选择校园地点。');
  if (filters.category_l1 && !Object.hasOwn(fixtures.meta.categories, filters.category_l1)) fail(422, '请选择物品类别。');
  if (filters.days && !['1', '7', '30'].includes(filters.days)) fail(422, '请选择有效的时间范围。');
  if (filters.radius && !['300', '1000', '3000'].includes(filters.radius)) fail(422, '请选择有效的距离范围。');
  for (const date of [filters.date_from, filters.date_to].filter(Boolean)) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(Date.parse(date))) fail(422, '请选择有效日期。');
  }
  if (filters.date_from && filters.date_to && filters.date_from > filters.date_to) fail(422, '开始日期不能晚于结束日期。');
  if (body.recall && (!Array.isArray(body.recall) || body.recall.length > 5)) fail(422, '最多填写五段地点。');
  const recall = (body.recall || []).map((stop) => {
    if (!knownLocation(stop?.location)) fail(422, '请为每一段选择地点。');
    const from = validateText(stop.from, 24, '开始时间');
    const to = validateText(stop.to, 24, '结束时间');
    if (from && !Number.isFinite(timestamp(from)) || to && !Number.isFinite(timestamp(to)) ||
        from && to && timestamp(to) < timestamp(from)) fail(422, '回忆时段的起止时间有误。');
    return { location: stop.location, from, to };
  });
  return { kind, text, filters, recall };
}

function demandStatus(demand) {
  return demand.status === 'active' && timestamp(demand.expires_at) <= Date.now() ? 'expired' : demand.status;
}

function demandView(demand) {
  return { ...demand, status: demandStatus(demand) };
}

function notifyMatches(db, item, person) {
  const itemLabel = itemView(item).title;
  for (const match of relatedMatches(db, person, item).matches.filter((value) => value.score >= 0.56 && value.item.owner_id !== item.owner_id).slice(0, 5)) {
    if (item.match_alerts && match.review !== 'excluded') {
      notify(db, item.owner_id, match.item, '有新的相关线索', match.item.title + ' · ' + match.explain.slice(0, 2).join('、'),
        'match_digest', null, 'item:' + item.id + ':' + match.id);
    }
    const target = getItem(db, match.id);
    const targetOwner = target.owner_id;
    if ((db.live || people[targetOwner]) && target.match_alerts !== false && db.match_reviews[targetOwner]?.['item:' + target.id]?.[item.id] !== 'excluded') {
      notify(db, targetOwner, item, '有新的相关线索', itemLabel, 'match_digest', null, 'item:' + target.id + ':' + item.id);
    }
  }
  for (const demand of list(db.demands)) {
    if (demand.owner_id === item.owner_id || demandStatus(demand) !== 'active') continue;
    const match = preview([itemView(item)], demand.criteria).matches[0];
    if (match?.score >= 0.56 && db.match_reviews[demand.owner_id]?.['demand:' + demand.id]?.[item.id] !== 'excluded') {
      notify(db, demand.owner_id, item, '寻物需求有新线索', itemLabel + ' · ' + match.explain.slice(0, 2).join('、'),
        'demand_match', null, 'demand:' + demand.id + ':' + item.id, demand.id);
    }
  }
}

function credits(db, person, amount, label, key) {
  if (!db.entries.some((entry) => entry.person === person && entry.key === key)) {
    db.entries.push({ person, amount, label, key, date: now() });
  }
}

function saveItem(db, person, body, old) {
  const owner = signedIn(person);
  if (old && (old.owner_id !== owner || !db.items[old.id])) fail(403, '只有记录的发布者可以修改。');
  if (old && (!['active', 'claiming'].includes(old.status) || body.version !== old.version)) fail(409, '记录有更新，请返回详情后重新编辑。');
  const submissionId = old ? old.submission_id : validateText(body.submission_id, 80, '提交编号');
  if (!old && submissionId) {
    const submitted = list(db.items).find((entry) => entry.owner_id === owner && entry.submission_id === submissionId);
    if (submitted) return { id: submitted.id, item: itemView(submitted), version: submitted.version, replayed: true, demo: !db.live };
  }
  if (!['lost', 'found'].includes(body.kind) || old && body.kind !== old.kind) fail(422, '请选择有效的失物或拾物类型。');
  const fields = body.overrides || {};
  const title = validateText(fields.title, 36, '物品标题', true);
  const description = validateText(body.text, 400, '描述');
  const material = validateText(body.material, 40, '材质');
  const location = validateText(body.location_name, 80, '地点');
  if (location && !fixtures.meta.locations.some((loc) => loc.name === location)) fail(422, '请选择校园地点。');
  const floor = validateText(body.floor, 12, '楼层');
  if (floor && (!location || !/^(?:[1-9]|1[0-9]|20|B[1-3])$/.test(floor))) fail(422, '请选择建筑及有效楼层。');
  const occurred = body.occurred_from || null;
  const end = body.occurred_to || null;
  if (occurred && (typeof occurred !== 'string' || !Number.isFinite(timestamp(occurred)) || timestamp(occurred) > Date.now() + 60000)) fail(422, '请选择有效且已经发生的时间。');
  if (end && (!occurred || typeof end !== 'string' || !Number.isFinite(timestamp(end)) || timestamp(end) < timestamp(occurred) || timestamp(end) > Date.now() + 60000)) fail(422, '请选择有效的发生时段。');
  const category = validateText(fields.category_l1, 24, '物品类别') || '其他';
  const subcategory = validateText(fields.category_l2, 24, '物品子类别') || '其他';
  const children = fixtures.meta.categories[category];
  if (!Array.isArray(children) || subcategory !== '其他' && !children.includes(subcategory)) fail(422, '请选择有效的物品类别。');
  const isDocument = category === '证件卡片';
  if (db.live && !isDocument && /身份证|校园卡|银行卡|门禁卡|护照/.test(title)) fail(422, '证件请在证件卡片类别下发布。');
  const sensitive = isSensitive({ category_l1: category, category_l2: subcategory, is_document: isDocument });
  const images = photoList(body.image_keys, 3, (old?.images || []).map((image) => image.url));
  if (sensitive && images.length) fail(422, '此类物品由服务点核对，请移除照片。');
  const detail = validateText(body.item_detail, 32, '结构化特征');
  if (detail && !detailChoices[subcategory]?.options.includes(detail)) fail(422, '请选择有效的物品特征。');
  const colors = Array.isArray(fields.colors) ? fields.colors.slice(0, 6).map((color) => validateText(color, 12, '颜色')) : [];
  const marks = Array.isArray(body.public_marks) ? body.public_marks.slice(0, 6).map((mark) => validateText(mark, 80, '公开特征')) : [];
  const item = {
    id: old?.id || id(), kind: body.kind, status: old?.status || 'active', version: (old?.version || 0) + 1, title,
    canonical_desc: description || [title, material, ...colors].filter(Boolean).join(' · '), raw_text: description,
    category_l1: category, category_l2: subcategory, is_document: isDocument,
    colors, attrs: { material }, location: location || null, floor: floor || null, occurred_from: occurred, occurred_to: end,
    item_detail: detail || null, match_alerts: body.match_alerts !== false,
    public_marks: marks, images: images.map((url, index) => ({ id: String(index), role: 'display', url })),
    cover_url: images[0] || null, source: 'web', owner_id: owner, created_at: old?.created_at || now(), custody: old?.custody || [],
    submission_id: submissionId || undefined,
  };
  if (old && isSensitive(old) !== sensitive) {
    for (const claim of list(db.claims)) {
      if (claim.item_id === item.id) claim.service_point_required = true;
    }
  }
  db.items[item.id] = item;
  if (!old && !db.live) credits(db, owner, 1, '发布合成线索', 'publish:' + item.id);
  notifyMatches(db, item, person);
  return { id: item.id, item: itemView(item), version: item.version, demo: !db.live };
}

function endItem(db, item, person, status) {
  if (!db.items[item.id] || item.owner_id !== signedIn(person)) fail(403, '只有记录的发布者可以操作。');
  if (['closed', 'withdrawn'].includes(item.status)) return ok();
  if (db.live && item.custody?.length) fail(409, '这件物品已由服务点保管，请通过认领交接处理。');
  const claims = list(db.claims).filter((claim) => claim.item_id === item.id && openClaimStates.includes(claim.status));
  if (claims.some((claim) => claim.status === 'handover' && timestamp(claim.handover_expires_at) > Date.now())) {
    fail(409, '已有认领在等待交接。请完成归还，或请申请人在认领页取消。');
  }
  db.items[item.id] = { ...item, status, version: item.version + 1 };
  if (status === 'withdrawn') {
    Object.assign(db.items[item.id], { images: [], cover_url: null, raw_text: '', canonical_desc: '', public_marks: [], item_detail: null, floor: null });
    for (const message of db.notifications) if (message.item_id === item.id) { message.body = '该线索已撤回'; message.read = true; }
  }
  for (const claim of claims) {
    const submitted = claim.status !== 'verifying';
    claim.status = 'cancelled';
    claim.updated_at = now();
    delete claim.code;
    delete claim.evidence;
    delete claim.answers;
    if (submitted) notify(db, claim.claimant_id, item, '认领申请已结束',
      status === 'withdrawn' ? '发布者已撤回线索。' : '发布者已关闭线索。', 'claim_review', claim.claim_id);
  }
  return ok();
}

const openClaimStates = ['verifying', 'pending_review', 'needs_details', 'handover'];

function updateCustody(item, person, body) {
  if (person?.role !== 'desk') fail(403, '需要服务点身份。');
  if (item.kind !== 'found' || item.status !== 'active' && item.status !== 'claiming') fail(409, '只有在架拾物可以入库或移交。');
  const previous = item.custody?.at(-1);
  if (body.version !== (item.version || 0)) fail(409, '保管记录已更新，请刷新后再处理。');
  const action = body.action;
  if (action !== (previous ? 'transfer' : 'checkin')) fail(409, '保管状态已更新，请刷新后再处理。');
  const point = validateText(body.point, 80, '服务点名称', true);
  const slot = validateText(body.slot, 40, '柜位', true);
  if (previous?.point === point && previous.slot === slot) fail(422, '请填写新的服务点或柜位。');
  if ((item.custody || []).length >= 50) fail(409, '该物品保管记录已达上限。');
  item.custody = [...(item.custody || []), { action, point, slot, actor: displayName(person.id), at: now() }];
  item.version = (item.version || 0) + 1;
  return { ...itemView(item, true), version: item.version };
}

function claimView(db, claim, person) {
  const item = getItem(db, claim.item_id);
  const { code, evidence, answers, extra_question, service_point_required, ...data } = claim;
  const actorId = person.id;
  const status = data.status === 'handover' && Date.parse(data.handover_expires_at) <= Date.now() ? 'expired' : data.status;
  const deskOnly = service_point_required || isSensitive(item) || Boolean(item.custody?.length);
  const reviewer = actorId !== claim.claimant_id && (person.role === 'desk' || (!deskOnly && actorId === item.owner_id));
  return { ...data, status, item: itemView(item), claimant: { nickname: displayName(claim.claimant_id) },
    answers: actorId === claim.claimant_id || reviewer ? answers : undefined,
    extra_question: actorId === claim.claimant_id || reviewer ? extra_question : undefined,
    needs_offline: deskOnly, is_claimant: actorId === claim.claimant_id,
    pickup_point: status === 'handover' && (reviewer || actorId === claim.claimant_id) ? item.custody?.at(-1)?.point : undefined,
    updated_at: status === 'expired' ? claim.handover_expires_at : claim.updated_at || claim.closed_at || claim.created_at,
    can_request_details: status === 'pending_review' && reviewer && !claim.extra_question,
    handover_code: status === 'handover' && actorId === claim.claimant_id ? code : null,
    can_review: status === 'pending_review' && reviewer,
    can_handover: status === 'handover' && reviewer,
    can_reschedule: status === 'expired' && actorId === claim.claimant_id && ['active', 'claiming'].includes(item.status),
    can_cancel: actorId === claim.claimant_id && openClaimStates.includes(status),
    evidence_count: actorId === claim.claimant_id || reviewer ? evidence?.length || 0 : 0,
    evidence_images: status === 'pending_review' && reviewer ? evidence : undefined,
  };
}

function getClaim(db, claimId, person) {
  const actorId = signedIn(person);
  const claim = db.claims[claimId];
  if (!claim?.item_id) fail(404, '这次认领不存在。');
  const item = getItem(db, claim.item_id);
  if (actorId !== claim.claimant_id && actorId !== item.owner_id && person.role !== 'desk') fail(404, '这次认领不存在。');
  return claim;
}

function createClaim(db, item, person) {
  const actorId = signedIn(person);
  if (item.kind !== 'found' || !['active', 'claiming'].includes(item.status) || actorId === item.owner_id) fail(409, '当前线索不能发起认领。');
  const mine = list(db.claims).filter((c) => c.item_id === item.id && c.claimant_id === actorId);
  const ongoing = mine.find((c) => openClaimStates.includes(claimView(db, c, person).status));
  if (ongoing) return claimView(db, ongoing, person);
  if (mine.length >= 3) fail(429, '此物品的演示认领已达到次数上限。');
  const sample = item.id === demoItem;
  const claim = {
    claim_id: id(), item_id: item.id, claimant_id: actorId, status: 'verifying', created_at: now(),
    service_point_required: isSensitive(item) || Boolean(item.custody?.length),
    questions: sample ? [
      { id: 'mark', type: 'choice', text: '合成物品上的验证标志是什么？', options: ['圆形星星', '蓝色三角', '绿色方块'] },
      { id: 'detail', type: 'open', text: '填写本练习的合成证据编号。' },
    ] : [{ id: 'detail', type: 'open', text: db.live ? '描述只有失主知道、审核人可以核对的物品细节。' :
      '描述只有发布者能核对的合成细节，交由人工审核。' }],
  };
  db.claims[claim.claim_id] = claim;
  return claimView(db, claim, person);
}

function issueCode(claim) {
  const previous = claim.code;
  do {
    claim.code = String(100000 + crypto.getRandomValues(new Uint32Array(1))[0] % 900000);
  } while (previous === claim.code);
  claim.handover_expires_at = new Date(Date.now() + DAY).toISOString();
  claim.code_attempts = 0;
}

function advanceClaim(db, claim, person, action, body) {
  const view = claimView(db, claim, person);
  const item = getItem(db, claim.item_id);
  const claimant = person.id === claim.claimant_id;
  if (action === 'cancel' && view.can_cancel) {
    claim.status = 'cancelled';
    delete claim.code;
    delete claim.evidence;
    delete claim.answers;
  } else if (action === 'handover/reschedule' && view.can_reschedule) {
    if (list(db.claims).some((other) => other !== claim && other.item_id === item.id &&
        ['handover', 'closed'].includes(claimView(db, other, person).status))) fail(409, '该物品已有正在交接或已完成的申请。');
    claim.status = 'pending_review';
    delete claim.code_attempts;
    delete claim.handover_expires_at;
    notify(db, view.needs_offline ? 'desk' : item.owner_id, item, '申请重新安排领取', '请复核后重新安排交接。', 'claim_review', claim.claim_id);
  } else if (action === 'answers' && claimant && ['verifying', 'needs_details'].includes(view.status)) {
    const questions = view.status === 'needs_details' ? [claim.extra_question] : claim.questions;
    if (!Array.isArray(body.answers) || body.answers.length !== questions.length) fail(422, '请完成作答。');
    const answers = questions.map((q) => ({ question_id: q.id, answer: validateText(body.answers.find((a) => a?.question_id === q.id)?.answer, 120, '回答', true) }));
    claim.answers = view.status === 'needs_details' ? [...claim.answers, ...answers] : answers;
    const images = photoList(body.evidence_keys, 2, claim.evidence || []);
    if (images.length || view.status === 'verifying') claim.evidence = images;
    if (view.status === 'verifying' && item.id === demoItem && (claim.answers[0].answer !== '蓝色三角' || claim.answers[1].answer.toUpperCase() !== 'WG-02')) {
      claim.status = 'rejected';
      delete claim.evidence;
    } else {
      claim.status = 'pending_review';
      notify(db, view.needs_offline ? 'desk' : item.owner_id, item, '待处理的认领', '请核对申请材料。', 'claim_review', claim.claim_id);
    }
  } else if (action === 'supplement' && view.can_request_details) {
    claim.extra_question = { id: 'extra', type: 'open', text: validateText(body.question, 120, '补充问题', true) };
    claim.status = 'needs_details';
    notify(db, claim.claimant_id, item, '请补充认领材料', '请在办事大厅查看审核方的问题。', 'claim_review', claim.claim_id);
  } else if (action === 'review' && view.can_review) {
    if (body.approve === true) {
      if (list(db.claims).some((other) => other !== claim && other.item_id === item.id && ['handover', 'closed'].includes(claimView(db, other, person).status))) fail(409, '该物品已有正在交接或已完成的申请。');
      claim.status = 'handover';
      issueCode(claim);
    } else if (body.approve === false) {
      claim.status = 'rejected';
      delete claim.code;
    } else fail(422, '请选择通过或拒绝。');
    delete claim.evidence;
    notify(db, claim.claimant_id, item, '认领状态已更新', claim.status === 'handover' ? '请查看交接码。' : '审核未通过。', 'claim_review', claim.claim_id);
  } else if (action === 'handover/regenerate' && claimant && view.status === 'handover') {
    issueCode(claim);
  } else if (action === 'handover' && view.can_handover) {
    if (claim.code_attempts >= 5) fail(429, '核销尝试次数已用完，请由失主重新生成演示码。');
    if (body.code !== claim.code) {
      claim.code_attempts += 1;
      return { error: '交接码不符。请核对失主页面上的当前交接码。', status: 422 };
    }
    claim.status = 'closed';
    claim.closed_at = now();
    delete claim.code;
    const custody = [...(item.custody || [])];
    if (custody.length) custody.push({ ...custody.at(-1), action: 'release', actor: displayName(person.id), at: now() });
    db.items[item.id] = { ...item, custody, status: 'closed', version: (item.version || 0) + 1 };
    for (const other of list(db.claims).filter((c) => c !== claim && c.item_id === item.id && openClaimStates.includes(c.status))) {
      other.status = 'cancelled';
      other.updated_at = now();
      delete other.code;
      delete other.evidence;
      delete other.answers;
      notify(db, other.claimant_id, item, '线索已完成归还', '此申请已结束。', 'claim_review', other.claim_id);
    }
    if (!db.live) {
      credits(db, claim.claimant_id, 5, '完成演示认领', `claim:${claim.claim_id}`);
      credits(db, item.owner_id, 10, '完成演示归还', `return:${claim.claim_id}`);
    }
    notify(db, claim.claimant_id, item, db.live ? '交接已完成' : '演示交接已完成', '记录已标记为已归还。', 'claim_done', claim.claim_id);
  } else fail(409, '当前身份或认领状态无法执行此操作。');
  claim.updated_at = now();
  return claimView(db, claim, person);
}

function conversationView(db, conv, person) {
  const other = conv.participants.find((value) => value !== person.id);
  const item = itemView(getItem(db, conv.item_id));
  const last = conv.messages.at(-1);
  const blocked = db.blocks[person.id] || [];
  return { id: conv.id, item: { id: item.id, title: item.title, cover_url: item.cover_url, kind: item.kind },
    other: { id: other, nickname: displayName(other) }, last_message: last?.body || '', last_at: last?.created_at || conv.created_at,
    unread: conv.messages.filter((m) => m.sender !== person.id && !m.read).length,
    blocked: blocked.includes(other), unavailable: item.status === 'withdrawn' || item.sensitive };
}

function openConversation(db, item, person) {
  const user = signedIn(person);
  if (item.status === 'withdrawn' || user === item.owner_id || isSensitive(item)) fail(409, '这条线索不能发起会话。敏感物品由服务点核对。');
  if ((db.blocks[user] || []).includes(item.owner_id) || (db.blocks[item.owner_id] || []).includes(user)) fail(403, '当前无法开启这段会话。');
  let conv = list(db.conversations).find((c) => c.item_id === item.id && c.participants.includes(user) && c.participants.includes(item.owner_id));
  if (!conv) {
    conv = { id: id(), item_id: item.id, participants: [user, item.owner_id], messages: [], created_at: now() };
    db.conversations[conv.id] = conv;
  }
  return conversationView(db, conv, person);
}

const catalog = [{ id: 'demo-badge', title: '智寻演示纪念章', cost: 5, desc: '本地演示奖励' }];

function karma(db, person) {
  const owner = signedIn(person);
  const entries = db.entries.filter((entry) => entry.person === owner);
  const earned = entries.filter((e) => e.amount > 0).reduce((sum, e) => sum + e.amount, 0);
  const spent = -entries.filter((e) => e.amount < 0).reduce((sum, e) => sum + e.amount, 0);
  const level = earned >= 20 ? 2 : 1;
  return { points: earned - spent, earned, spent, level, title: level === 1 ? '珞珈新芽' : '珞珈志愿者', next_at: level === 1 ? 20 : null,
    catalog: catalog.map((entry) => ({ ...entry, redeemed: entries.some((e) => e.key === `reward:${entry.id}`) })), entries: entries.slice().reverse(), demo: true };
}

function itemRows(db, person, search) {
  const params = Object.fromEntries(search);
  const mine = params.mine === 'true';
  const owner = mine ? signedIn(person) : null;
  const matches = records(db).filter((item) => mine ? item.owner_id === owner && Boolean(db.items[item.id]?.version) : item.status === 'active');
  const items = matches.map((item) => ({ ...itemView(item, mine), version: mine ? item.version : undefined }))
    .filter(filtersFor(params)).sort((a, b) => timestamp(b.created_at) - timestamp(a.created_at));
  const limit = Math.max(1, Math.min(100, Number.parseInt(params.limit, 10) || 20));
  const offset = Math.max(0, Number.parseInt(params.offset, 10) || 0);
  return { total: items.length, items: items.slice(offset, offset + limit) };
}

export function route(db, person, method, url, body) {
  const path = url.pathname;
  const params = url.searchParams;
  const get = method === 'GET';
  const post = method === 'POST';
  const live = Boolean(db?.live);
  if (get && path === '/api/meta') return { ...fixtures.meta, demo: !live,
    radiusLocations: fixtures.meta.locations.map(({ name }) => name).filter(campusPin) };
  if (get && path === '/api/auth/me') return person ? { ...person, logged_in: true, demo: !live } : { logged_in: false, demo: !live };
  if (post && path === '/api/auth/login') {
    if (live) fail(403, '请通过站点账号登录。');
    if (!Object.hasOwn(people, body.persona || '')) fail(422, '请选择预置的演示身份。');
    const selected = people[body.persona];
    session(selected);
    return { ...selected, logged_in: true, demo: true };
  }
  if (post && path === '/api/auth/logout') { if (live) fail(403, '请通过站点账号退出。'); session(null); return ok(); }
  if (get && path === '/api/items') return itemRows(db, person, params);
  if (post && path === '/api/items') return saveItem(db, person, body);
  if (post && path === '/api/match/preview') return matchesFor(db, person, searchOptions(body));
  if (get && path === '/api/map') return { ...mapData(records(db), Object.fromEntries(params)), demo: !live };

  const itemRoute = path.match(/^\/api\/items\/([\w-]+)(?:\/(matches|claims|close|match-review|custody))?$/);
  if (itemRoute) {
    const item = getItem(db, itemRoute[1]);
    const action = itemRoute[2];
    if (!action && method === 'DELETE') return endItem(db, item, person, 'withdrawn');
    if (action === 'close' && post) return endItem(db, item, person, 'closed');
    if (item.status === 'withdrawn') fail(410, '这条线索已撤回。');
    if (action === 'custody' && post) {
      if (!Object.hasOwn(db.items, item.id)) fail(409, '只有实际发布的拾物可以保管。');
      return updateCustody(item, person, body);
    }
    if (!action && method === 'PATCH') return saveItem(db, person, body, item);
    if (!action && get) {
      const owner = item.owner_id === person?.id;
      return { ...itemView(item, owner || person?.role === 'desk'), version: owner ? item.version : undefined,
        can_edit: owner && item.version > 0 && !['closed', 'withdrawn'].includes(item.status) };
    }
    if (action === 'matches' && get) return relatedMatches(db, person, item);
    if (action === 'match-review' && post) {
      if (![null, 'possible', 'excluded'].includes(body.review)) fail(422, '请选择有效的筛选标记。');
      const scope = live ? signedIn(person) : person?.id || 'guest';
      const context = validateText(body.context, 3000, '搜索范围', true);
      if (!/^(item:|demand:|search:\[)/.test(context)) fail(422, '请从匹配列表标记线索。');
      const contexts = db.match_reviews[scope] ||= {};
      if (!Object.hasOwn(contexts, context) && Object.keys(contexts).length >= 60) delete contexts[Object.keys(contexts)[0]];
      const marks = contexts[context] ||= {};
      if (!Object.hasOwn(marks, item.id) && Object.keys(marks).length >= 100) delete marks[Object.keys(marks)[0]];
      if (body.review) marks[item.id] = body.review; else delete marks[item.id];
      return { review: marks[item.id] || null };
    }
    if (action === 'claims' && post) return createClaim(db, item, person);
    if (action === 'claims' && get) {
      if (signedIn(person) !== item.owner_id && person.role !== 'desk') fail(403, '仅发布者或服务点可以查看申请。');
      return { claims: list(db.claims).filter((c) => c.item_id === item.id).map((claim) => claimView(db, claim, person)) };
    }
  }
  if (path === '/api/demands' && get) {
    const owner = signedIn(person);
    return { demands: list(db.demands).filter((demand) => demand.owner_id === owner).map(demandView)
      .sort((a, b) => b.created_at.localeCompare(a.created_at)) };
  }
  if (path === '/api/demands' && post) {
    const owner = signedIn(person);
    const criteria = searchOptions({ ...body, kind: 'lost' });
    if (!criteria.text && !criteria.recall.length && !criteria.filters.category_l1) fail(422, '请填写物品、类别或曾去过的地点。');
    const owned = list(db.demands).filter((demand) => demand.owner_id === owner);
    const context = searchContext('lost', criteria.text, criteria.filters, criteria.recall);
    const existing = owned.find((demand) => demandStatus(demand) === 'active' && demand.key === context);
    if (existing) return demandView(existing);
    if (owned.filter((demand) => demandStatus(demand) === 'active').length >= 10) fail(409, '同时最多保留十条寻物需求。');
    const demand = { id: id(), owner_id: owner, criteria, key: context,
      title: criteria.text || criteria.filters.category_l1 || criteria.recall.map((stop) => stop.location).join('、'),
      status: 'active', created_at: now(), expires_at: new Date(Date.now() + 14 * DAY).toISOString() };
    db.demands[demand.id] = demand;
    return demandView(demand);
  }
  const demandRoute = path.match(/^\/api\/demands\/([\w-]+)(?:\/(matches|complete))?$/);
  if (demandRoute) {
    const demand = db.demands[demandRoute[1]];
    if (!demand?.id || demand.owner_id !== signedIn(person)) fail(404, '寻物需求不存在。');
    if (get && !demandRoute[2]) return demandView(demand);
    if (get && demandRoute[2] === 'matches') return matchesFor(db, person, { ...demand.criteria, context: 'demand:' + demand.id });
    if (post && demandRoute[2] === 'complete') {
      demand.status = 'completed';
      return demandView(demand);
    }
    if (method === 'DELETE' && !demandRoute[2]) {
      delete db.demands[demand.id];
      db.notifications = db.notifications.filter((entry) => entry.demand_id !== demand.id);
      if (db.match_reviews[demand.owner_id]) delete db.match_reviews[demand.owner_id]['demand:' + demand.id];
      return ok();
    }
  }
  if (get && path === '/api/claims') {
    const owner = signedIn(person);
    const claims = list(db.claims);
    return {
      claims: claims.filter((claim) => claim.claimant_id === owner).map((claim) => claimView(db, claim, person)),
      incoming: claims.filter((claim) => claim.claimant_id !== owner && (person.role === 'desk' || getItem(db, claim.item_id).owner_id === owner))
        .map((claim) => claimView(db, claim, person)).filter((claim) => claim.can_review || claim.can_handover),
    };
  }
  const claimRoute = path.match(/^\/api\/claims\/([\w-]+)(?:\/(answers|review|supplement|handover(?:\/(?:regenerate|reschedule))?|cancel))?$/);
  if (claimRoute) {
    const claim = getClaim(db, claimRoute[1], person);
    if (get && !claimRoute[2]) return claimView(db, claim, person);
    if (post && claimRoute[2]) return advanceClaim(db, claim, person, claimRoute[2], body);
  }
  if (path === '/api/inbox' && get) {
    const owner = signedIn(person);
    const entries = db.notifications.filter((n) => n.to === owner || person.role === 'desk' && n.to === 'desk').map((entry) => {
      if (!['match_digest', 'demand_match'].includes(entry.event_type)) return entry;
      const item = getItem(db, entry.item_id);
      return item.status !== 'withdrawn' && isSensitive(item) ? { ...entry, body: itemView(item).title } : entry;
    });
    const unread = entries.filter((n) => !n.read);
    const chat_unread = list(db.conversations).filter((c) => c.participants.includes(owner)).reduce((sum, c) => sum + conversationView(db, c, person).unread, 0);
    return { unread: unread.length, chat_unread, items: params.get('only_unread') === 'true' ? unread : entries };
  }
  if (path === '/api/inbox/read' && post) {
    const owner = signedIn(person);
    for (const entry of db.notifications) if ((entry.to === owner || person.role === 'desk' && entry.to === 'desk') && (!body.id || body.id === entry.id)) entry.read = true;
    return ok();
  }
  if (path === '/api/conversations' && post) return openConversation(db, getItem(db, body.item_id), person);
  if (path === '/api/conversations' && get) {
    const owner = signedIn(person);
    return { conversations: list(db.conversations).filter((c) => c.participants.includes(owner)).map((c) => conversationView(db, c, person)).sort((a, b) => b.last_at.localeCompare(a.last_at)) };
  }
  const chatRoute = path.match(/^\/api\/conversations\/([\w-]+)(?:\/(messages|read|block))?$/);
  if (chatRoute) {
    const owner = signedIn(person);
    const conv = db.conversations[chatRoute[1]];
    if (!conv?.participants?.includes(owner)) fail(404, '会话不存在。');
    const view = conversationView(db, conv, person);
    if (get && !chatRoute[2]) return { conversation: view, messages: conv.messages.map((m) => ({ ...m, mine: m.sender === owner })) };
    if (post && chatRoute[2] === 'messages') {
      if (view.blocked || view.unavailable || (db.blocks[view.other.id] || []).includes(owner)) fail(403, '当前无法发送消息。');
      if (conv.messages.length >= 100) fail(429, '演示会话最多保留 100 条消息。');
      const text = validateText(body.body, 400, '消息', true);
      conv.messages.push({ id: id(), sender: owner, body: text, created_at: now(), read: false });
      return ok();
    }
    if (post && chatRoute[2] === 'read') {
      for (const message of conv.messages) if (message.sender !== owner) message.read = true;
      return ok();
    }
    if (post && chatRoute[2] === 'block') {
      const ids = new Set(db.blocks[owner] || []);
      if (body.value) ids.add(view.other.id); else ids.delete(view.other.id);
      db.blocks[owner] = [...ids];
      return ok();
    }
  }
  if (path === '/api/me/karma' && get) return karma(db, person);
  if (path === '/api/me/redeem' && post) {
    const current = karma(db, person);
    const reward = current.catalog.find((r) => r.id === body.id);
    if (!reward || reward.redeemed || current.points < reward.cost) fail(409, '积分不足或该演示奖励已兑换。');
    credits(db, person.id, -reward.cost, `兑换${reward.title}`, `reward:${reward.id}`);
    return ok();
  }
  if (path === '/api/reports' && post) {
    const owner = signedIn(person);
    const item = getItem(db, body.item_id);
    const detail = validateText(body.detail, 240, '说明', true);
    const claim = body.claim_id ? getClaim(db, body.claim_id, person) : null;
    if (claim && (claim.item_id !== item.id || !claim.closed_at || Date.now() - Date.parse(claim.closed_at) > 2 * DAY)) fail(409, '只有 48 小时内完成的交接可提交争议。');
    const report = { id: id(), owner, item_id: item.id, claim_id: claim?.claim_id, detail, status: 'pending', created_at: now() };
    db.reports.unshift(report);
    return report;
  }
  if (path === '/api/reports' && get) {
    const owner = signedIn(person);
    return { reports: db.reports.filter((r) => r.owner === owner || person.role === 'desk') };
  }
  if (path === '/api/reports/resolve' && post) {
    signedIn(person);
    if (person.role !== 'desk') fail(403, '需要演示服务点身份。');
    const report = db.reports.find((r) => r.id === body.id);
    if (!report) fail(404, '找不到这条记录。');
    report.status = 'closed';
    notify(db, report.owner, getItem(db, report.item_id), '演示反馈已处理', '请在办事大厅查看记录。', 'report');
    return ok();
  }
  if (path === '/api/admin/overview' && get) {
    signedIn(person);
    if (person.role !== 'desk') fail(403, '需要演示服务点身份。');
    const items = list(db.items).filter((item) => item.kind === 'found' && (['active', 'claiming'].includes(item.status) || item.custody?.length));
    return { claims: list(db.claims).map((claim) => claimView(db, claim, person)), reports: db.reports,
      items: items.map((item) => ({ ...itemView(item, true), version: item.version || 0 })),
      metrics: { active: list(db.items).filter((item) => item.status === 'active').length,
        returned: list(db.claims).filter((claim) => claim.status === 'closed').length,
        openDemands: list(db.demands).filter((demand) => demandStatus(demand) === 'active').length } };
  }
  if (!live && path === '/api/demo/export' && get) return { ...db,
    items: Object.fromEntries(list(db.items).map((item) => [item.id, publicFields(item)])),
    claims: list(db.claims).map(({ code, evidence, answers, extra_question, ...claim }) => claim) };
  if (!live && path === '/api/demo/reset' && post) {
    try { localStorage.removeItem(STORAGE); } catch { fail(503, '当前浏览器无法清除演示存储。'); }
    session(null);
    return ok();
  }
  fail(404, '这个接口未开放。');
}

export function installDemo() {
  const nativeFetch = window.fetch.bind(window);
  window.fetch = async (input, options) => {
    const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url, location.href);
    if (url.origin !== location.origin || !url.pathname.startsWith('/api/')) return nativeFetch(input, options);
    const method = String(options?.method || input?.method || 'GET').toUpperCase();
    const execute = () => {
      try {
        if (options?.signal?.aborted) throw options.signal.reason;
        const body = options?.body ? JSON.parse(options.body) : {};
        if (!body || typeof body !== 'object' || Array.isArray(body)) fail(422, '请求格式不正确。');
        const noRecords = ['/api/demo/reset', '/api/meta', '/api/auth/me', '/api/auth/login', '/api/auth/logout'];
        const db = noRecords.includes(url.pathname) ? null : storeRead();
        const result = route(db, actor(), method, url, body);
        if (method !== 'GET' && !['/api/auth/login', '/api/auth/logout', '/api/match/preview', '/api/demo/reset'].includes(url.pathname)) {
          try { localStorage.setItem(STORAGE, JSON.stringify(db)); }
          catch { fail(507, '无法保存演示记录。请减小图片，或在隐私说明中清理旧数据后重试。'); }
        }
        return result?.error ? response({ detail: result.error }, result.status) : response(result);
      } catch (error) {
        if (error.name === 'AbortError' || error.name === 'TimeoutError') throw error;
        return response({ detail: error.status ? error.message : '请求数据无法处理。' }, error.status || 422);
      }
    };
    return method !== 'GET' && navigator.locks ? navigator.locks.request(STORAGE, { signal: options?.signal }, execute) : execute();
  };
}
