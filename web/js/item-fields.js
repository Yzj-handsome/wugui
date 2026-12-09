import fixtures from '../demo-data.js?v=20261208-cloud1';

export const detailChoices = {
  耳机: { label: '耳机配置', options: ['单只', '一对（不含充电盒）', '一对及充电盒', '仅充电盒'] },
  钥匙: { label: '钥匙数量', options: ['1 把', '2 把', '3 把及以上'] },
  钥匙串: { label: '钥匙数量', options: ['1 把', '2 把', '3 把及以上'] },
};

export function isSensitive(item) {
  const { category_l1: group, category_l2: category } = item;
  return Boolean(item.is_document) || group === '证件卡片' ||
    (['钥匙与挂件', '钱包与包'].includes(group) && (!category || category === '其他')) ||
    ['钥匙', '钥匙串', '证件套', '钱包', '手机', '电脑与平板', '相机', '摄影器材', '智能手表', '首饰'].includes(category);
}

const parents = new Map(fixtures.meta.locations.map(({ name, parent }) => [name, parent]));

export function campusArea(location) {
  if (!parents.has(location)) return null;
  let area = location;
  while (parents.get(area)) area = parents.get(area);
  return area;
}

export function publicFields(item) {
  if (!isSensitive(item)) return item;
  const [start, end] = publicWindow(item.occurred_from, item.occurred_to);
  const group = fixtures.meta.categories[item.category_l1];
  const title = Array.isArray(group) && group.includes(item.category_l2) && item.category_l2 !== '其他'
    ? item.category_l2 : Array.isArray(group) ? item.category_l1 : '敏感物品';
  return {
    ...item, title,
    canonical_desc: '由服务点核对后归还。', raw_text: '', public_marks: [],
    location: campusArea(item.location), floor: null, occurred_from: start, occurred_to: end,
    colors: [], item_detail: null, brand: null, attrs: {}, cover_url: null, images: [],
  };
}

const shanghaiOffset = 8 * 3600000;
const dateInCampus = (value) => new Date(value + shanghaiOffset).toISOString().slice(0, 10);

export function publicWindow(start, end) {
  if (!start) return [null, null];
  const first = Date.parse(hasOffset(start) ? start : start + '+08:00');
  const last = end ? Date.parse(hasOffset(end) ? end : end + '+08:00') : first;
  if (!Number.isFinite(first) || !Number.isFinite(last)) return [null, null];
  return [dateInCampus(first) + 'T00:00:00+08:00', dateInCampus(last) + 'T23:59:59+08:00'];
}

const hasOffset = (value) => /(?:Z|[+-]\d\d:\d\d)$/i.test(value);

export const quickTimes = [
  ['today-morning', '今天上午'], ['today-afternoon', '今天下午'], ['today-evening', '今天晚上'],
  ['yesterday-morning', '昨天上午'], ['yesterday-afternoon', '昨天下午'], ['yesterday-evening', '昨天晚上'],
];

export function quickWindow(value, now = Date.now()) {
  const [day, period] = value.split('-');
  const date = dateInCampus(now - (day === 'yesterday' ? 86400000 : 0));
  const [start, end] = { morning: ['06:00', '11:59'], afternoon: ['12:00', '17:59'], evening: ['18:00', '23:59'] }[period];
  const from = date + 'T' + start;
  if (Date.parse(from + '+08:00') > now) return null;
  const latest = new Date(now + shanghaiOffset).toISOString().slice(0, 16);
  const to = date + 'T' + end;
  return [from, to < latest ? to : latest];
}
