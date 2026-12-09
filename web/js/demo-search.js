import fixtures from '../demo-data.js?v=20261208-cloud1';
import { campusArea, isSensitive } from './item-fields.js?v=20261208-cloud1';
import { campusDistance, campusPin } from './campus-places.js?v=20261208-cloud1';

const campusTime = new Intl.DateTimeFormat('zh-CN', {
  timeZone: 'Asia/Shanghai', year: 'numeric', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});

export function timestamp(value) {
  if (!value) return NaN;
  return Date.parse(/(?:Z|[+-]\d\d:\d\d)$/i.test(value) ? value : `${value}+08:00`);
}

export function eventTime(value) {
  const time = timestamp(value);
  if (!Number.isFinite(time)) return '';
  const parts = Object.fromEntries(campusTime.formatToParts(time).map(({ type, value: part }) => [type, part]));
  return `${parts.year}年${parts.month}月${parts.day}日 ${parts.hour}:${parts.minute}`;
}

export function eventWindow(from, to, dateOnly = false) {
  const start = eventTime(from);
  if (!start) return '';
  const end = eventTime(to);
  const [startDate] = start.split(' ');
  if (dateOnly) return end && !end.startsWith(startDate + ' ') ? startDate + ' 至 ' + end.split(' ')[0] : startDate;
  return end && start !== end ? start + ' 至 ' + (end.startsWith(startDate + ' ') ? end.split(' ')[1] : end) : start;
}

const normalize = (value) => String(value || '').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
const aliases = {
  耳机: ['airpods', '耳塞', 'headphones'], 蓝牙音箱: ['蓝牙喇叭', 'speaker'],
  水杯: ['保温杯', '杯子', '随行杯', '水壶'], 校园卡: ['学生卡', '饭卡', '一卡通'],
  电脑与平板: ['笔记本电脑', '平板', 'ipad', 'macbook'], 手机: ['iphone', '智能手机'],
  钥匙: ['钥匙串', '车钥匙'], 雨伞: ['折叠伞', '遮阳伞'], 身份证件: ['身份证', '护照'],
};
const categories = Object.entries(fixtures.meta.categories).flatMap(([parent, children]) =>
  children.map((child) => ({ parent, child, terms: [child, ...(aliases[child] || [])].map(normalize) })));
const colors = ['黑', '白', '红', '绿', '蓝', '紫', '粉', '灰', '黄', '棕', '银', '金'];

function words(text) {
  const query = normalize(text);
  const category = categories.filter((c) => c.terms.some((term) => query.includes(term)))
    .sort((a, b) => longest(b, query) - longest(a, query))[0];
  const color = colors.find((name) => query.includes(`${name}色`));
  return { query, category, color };
}

function longest(category, text) {
  return Math.max(...category.terms.filter((term) => text.includes(term)).map((term) => term.length));
}

export function filtersFor(values = {}) {
  const { kind, category_l1, location, near, radius, days, date_from, date_to, status } = values;
  const low = date_from ? timestamp(`${date_from}T00:00:00`) : -Infinity;
  const high = date_to ? timestamp(`${date_to}T23:59:59.999`) : Infinity;
  const recent = days ? Date.now() - Number(days) * 86400000 : -Infinity;
  const hasTime = Boolean(days || date_from || date_to);
  return (item) => {
    if (kind && kind !== item.kind || category_l1 && category_l1 !== item.category_l1 || status && status !== item.status) return false;
    const start = timestamp(item.occurred_from);
    const end = timestamp(item.occurred_to);
    if (hasTime && (!Number.isFinite(start) || start > high || (Number.isFinite(end) ? end : start) < Math.max(low, recent))) return false;
    if (near && radius && campusPin(near)) {
      const distance = campusDistance(near, item.location);
      return distance !== null && distance <= Number(radius);
    }
    const place = near || location;
    return !place || item.location === place || campusArea(item.location) === place ||
      fixtures.meta.locations.some((loc) => loc.name === item.location && loc.parent === place);
  };
}

export function searchContext(kind, text, filters = {}, recall = []) {
  return 'search:' + JSON.stringify([kind || 'lost', normalize(text), filters, recall]);
}

function compatibleRecall(recall, item) {
  return recall.find((stop) => {
    if (!filtersFor({ location: stop.location })(item)) return false;
    const start = timestamp(item.occurred_from);
    if (!Number.isFinite(start)) return !stop.from && !stop.to;
    const end = timestamp(item.occurred_to) || start;
    return (!stop.from || end >= timestamp(stop.from)) && (!stop.to || start <= timestamp(stop.to));
  });
}

export function preview(records, { kind, text, filters = {}, reference, recall = [] }) {
  const { query, category, color } = words(text);
  const parsed = { title: String(text || '').trim().slice(0, 36), engine: 'local', draft: {} };
  if (category) Object.assign(parsed.draft, { category_l1: category.parent, category_l2: category.child });
  if (color) parsed.draft.colors = [{ name: color }];
  const candidates = records.filter(filtersFor({
    ...filters, near: filters.radius ? filters.location : undefined, kind: kind === 'found' ? 'lost' : 'found', status: 'active',
  }));
  const matches = [];
  if (query.length || recall.length || filters.category_l1) for (const item of candidates) {
    const stop = compatibleRecall(recall, item);
    if (recall.length && !stop) continue;
    const title = normalize(item.title);
    const desc = normalize([item.canonical_desc, item.raw_text, item.brand, item.category_l2].join(' '));
    const keywordMatch = Boolean(query && (title.includes(query) || desc.includes(query) || (title.length > 2 && query.includes(title))));
    const categoryMatch = Boolean(category && (item.category_l2 === category.child || category.terms.some((term) => title.includes(term) || desc.includes(term))));
    if (query && !keywordMatch && !categoryMatch) continue;
    const colorMatch = Boolean(color && item.colors?.some((value) => value.includes(color)));
    const conflict = Boolean(color && item.colors?.length && !colorMatch);
    const explain = [keywordMatch && '关键词一致', (categoryMatch || filters.category_l1) && '物品类别一致', colorMatch && '颜色一致'].filter(Boolean);
    const differences = [conflict && '颜色有差异'].filter(Boolean);
    if (stop) explain.push('符合回忆中的' + stop.location + '时段');
    const location = reference?.location || filters.location;
    const distance = campusDistance(location, item.location);
    if (location && location === item.location) explain.push('地点相同');
    else if (distance === 0) explain.push('位于同一建筑');
    else if (distance != null && distance < 50) explain.push('两处直线距离不到 50 米');
    else if (distance != null && distance <= 1000) explain.push('两处直线相距约 ' + Math.round(distance / 50) * 50 + ' 米');
    else if (location && item.location && campusArea(location) && campusArea(location) === campusArea(item.location)) explain.push('同一学部');
    const start = timestamp(reference?.occurred_from);
    const otherStart = timestamp(item.occurred_from);
    let impossible = false;
    if (Number.isFinite(start) && Number.isFinite(otherStart)) {
      const end = timestamp(reference.occurred_to) || start;
      const otherEnd = timestamp(item.occurred_to) || otherStart;
      const hours = Math.max(start - otherEnd, otherStart - end, 0) / 3600000;
      impossible = kind === 'found' ? end < otherStart : otherEnd < start;
      if (impossible) differences.push('记录显示拾取时间早于遗失，请核对时间');
      else if (hours === 0) explain.push('发生时间范围重合');
      else if (hours < 1) explain.push('时间相差不到 1 小时');
      else if (hours <= 48) explain.push('时间相差约 ' + Math.round(hours) + ' 小时');
      else differences.push('发生时间相隔超过 2 天');
    } else if ((filters.days || filters.date_from || filters.date_to) && Number.isFinite(otherStart)) {
      explain.push('发生时间符合所选范围');
    }
    if (reference?.item_detail && item.item_detail && item.category_l2 === reference.category_l2) {
      if (item.item_detail === reference.item_detail) explain.push('物品配置相同');
      else differences.push('物品配置有差异');
    }
    const score = impossible ? 0.25 : differences.length ? (conflict ? 0.38 : 0.50) :
      Math.min(0.95, (keywordMatch ? 0.78 : 0.56) + (colorMatch ? 0.16 : 0) + (explain.length > 2 ? 0.08 : 0));
    matches.push({ id: item.id, item, score, tier: score >= 0.8 ? 'high' : score >= 0.5 ? 'confirm' : 'weak',
      textMatch: keywordMatch || categoryMatch, explain, differences });
  }
  matches.sort((a, b) => b.score - a.score || timestamp(b.item.created_at) - timestamp(a.item.created_at));
  return { parsed, matches: matches.slice(0, 30), analyzed_count: candidates.length, demo: true };
}

const periods = { night: [0, 6], morning: [6, 12], afternoon: [12, 18], evening: [18, 24] };
const hourMs = 3600000;
const dayMs = 24 * hourMs;

function overlapsPeriod(item, bounds) {
  if (!bounds) return true;
  const start = timestamp(item.occurred_from);
  if (!Number.isFinite(start)) return false;
  const finish = timestamp(item.occurred_to) || start;
  const campusStart = start + 8 * hourMs;
  const campusEnd = finish + 8 * hourMs;
  if (campusEnd - campusStart >= dayMs) return true;
  const firstDay = Math.floor(campusStart / dayMs) * dayMs;
  return [firstDay, firstDay + dayMs].some((day) =>
    campusStart < day + bounds[1] * hourMs && campusEnd >= day + bounds[0] * hourMs);
}

export function mapData(records, { kind, period }) {
  const buildings = new Map();
  for (const item of records.filter(filtersFor({ kind, status: 'active' }))) {
    if (!item.location || isSensitive(item) || !overlapsPeriod(item, periods[period])) continue;
    const pin = campusPin(item.location);
    const name = pin?.name || item.location;
    const building = buildings.get(name) || { name, pin, areas: new Map(), count: 0, lost: 0, found: 0 };
    const area = item.floor && item.location === name ? item.location + ' ' +
      (item.floor.startsWith('B') ? item.floor : item.floor + ' 楼') : item.location;
    const result = building.areas.get(area) || { name: area, count: 0, lost: 0, found: 0 };
    building.count += 1;
    building[item.kind] += 1;
    result.count += 1;
    result[item.kind] += 1;
    building.areas.set(area, result);
    buildings.set(name, building);
  }
  const hotspots = [...buildings.values()].filter((p) => p.count >= 2).sort((a, b) => b.count - a.count)
    .map(({ areas, ...building }) => ({
      ...building, areas: [...areas.values()].filter((area) => area.name !== building.name && area.count >= 2)
        .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'zh-CN')),
    }));
  return { hotspots, total: hotspots.reduce((sum, point) => sum + point.count, 0), demo: true };
}
