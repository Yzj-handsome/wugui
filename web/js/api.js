import { cloudFetch, demo, rememberSession } from './cloud.js';
async function request(path, { method = 'GET', body, signal } = {}) {
  const controller = new AbortController();
  const cancel = () => controller.abort();
  const timeout = setTimeout(cancel, 12000);
  if (signal?.aborted) cancel();
  else signal?.addEventListener('abort', cancel, { once: true });
  let res, data;
  try {
    res = demo ? await fetch(path, {
      method, signal: controller.signal, credentials: 'same-origin',
      headers: body ? { 'Content-Type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    }) : await cloudFetch(path,method,body,controller.signal);
    data = await res.json().catch((error) => {
      if (controller.signal.aborted) throw error;
      return null;
    });
  } catch (error) {
    if (controller.signal.aborted && !signal?.aborted) throw new Error('响应超时，请重试。');
    throw error;
  } finally {
    clearTimeout(timeout);
    signal?.removeEventListener('abort', cancel);
  }
  if (!res.ok || !data) {
    const error = new Error(data?.detail || '无法取得数据（' + res.status + '）。');
    error.status = res.status;
    throw error;
  }
  return data;
}

const write = (path, body = {}, method = 'POST') => request(path, { method, body });
const params = (values) => new URLSearchParams(Object.entries(values).filter(([, value]) => value != null && value !== '')).toString();
const item = (id) => '/api/items/' + id;
const claim = (id) => '/api/claims/' + id;
const conversation = (id) => '/api/conversations/' + id;

export const api = {
  meta: () => request('/api/meta'),
  whoami: () => request('/api/auth/me'),
  login: async (identity) => {
    if (demo) return write('/api/auth/login', { persona:identity });
    const result=await write(identity.register ? '/api/auth/register' : '/api/auth/login', {name:identity.name,password:identity.password});
    rememberSession(result.session);
  },
  logout: async () => { await write('/api/auth/logout'); if (!demo) rememberSession(null); },
  items: (query = {}, signal) => request('/api/items?' + params(query), { signal }),
  item: (id) => request(item(id)),
  createItem: (body) => write('/api/items', body),
  updateItem: (id, body) => write(item(id), body, 'PATCH'),
  deleteItem: (id) => write(item(id), {}, 'DELETE'),
  closeItem: (id) => write(item(id) + '/close'),
  itemMatches: (id) => request(item(id) + '/matches'),
  markMatch: (id, review, context) => write(item(id) + '/match-review', { review, context }),
  custody: (id, update) => write(item(id) + '/custody', update),
  demands: () => request('/api/demands'),
  createDemand: (filters) => write('/api/demands', filters),
  demandMatches: (id) => request('/api/demands/' + id + '/matches'),
  completeDemand: (id) => write('/api/demands/' + id + '/complete'),
  deleteDemand: (id) => write('/api/demands/' + id, {}, 'DELETE'),
  preview: (body, signal) => request('/api/match/preview', { method: 'POST', body, signal }),
  createClaim: (id) => write(item(id) + '/claims'),
  itemClaims: (id) => request(item(id) + '/claims'),
  claims: () => request('/api/claims'),
  claim: (id) => request(claim(id)),
  answer: (id, answers, evidence) => write(claim(id) + '/answers', { answers, evidence_keys: evidence }),
  handover: (id, code) => write(claim(id) + '/handover', { code }),
  regenerateCode: (id) => write(claim(id) + '/handover/regenerate'),
  rescheduleHandover: (id) => write(claim(id) + '/handover/reschedule'),
  reviewClaim: (id, approve) => write(claim(id) + '/review', { approve }),
  requestClaimDetails: (id, question) => write(claim(id) + '/supplement', { question }),
  cancelClaim: (id) => write(claim(id) + '/cancel'),
  inbox: () => request('/api/inbox'),
  markRead: (id) => write('/api/inbox/read', { id }),
  conversations: () => request('/api/conversations'),
  openConversation: (id) => write('/api/conversations', { item_id: id }),
  conversation: (id) => request(conversation(id)),
  sendMessage: (id, body) => write(conversation(id) + '/messages', { body }),
  readConversation: (id) => write(conversation(id) + '/read'),
  blockConversation: (id, value) => write(conversation(id) + '/block', { value }),
  karma: () => request('/api/me/karma'),
  map: (query, signal) => request('/api/map?' + params(query), { signal }),
  redeem: (id) => write('/api/me/redeem', { id }),
  report: (item_id, detail, claim_id) => write('/api/reports', { item_id, detail, claim_id }),
  reports: () => request('/api/reports'),
  resolveReport: (id) => write('/api/reports/resolve', { id }),
  overview: () => request('/api/admin/overview'),
  exportDemo: () => request('/api/demo/export'),
  resetDemo: () => write('/api/demo/reset'),
};

function jpegSize(view) {
  if (view.getUint16(0) !== 0xffd8) return null;
  let offset = 2;
  while (offset + 3 < view.byteLength && view.getUint8(offset) === 0xff) {
    while (offset < view.byteLength && view.getUint8(offset) === 0xff) offset += 1;
    if (offset + 2 >= view.byteLength) return null;
    const marker = view.getUint8(offset++);
    if (marker === 0xda || marker === 0xd9) return null;
    const length = view.getUint16(offset);
    if (length < 2 || offset + length > view.byteLength) return null;
    const frame = marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker);
    if (frame && length >= 7) return [view.getUint16(offset + 5), view.getUint16(offset + 3)];
    offset += length;
  }
  return null;
}

function imageSize(view, type) {
  if (view.byteLength < 24) return null;
  if (type === 'image/jpeg') return jpegSize(view);
  if (type === 'image/png' && view.getUint32(0) === 0x89504e47 && view.getUint32(4) === 0x0d0a1a0a && view.getUint32(12) === 0x49484452) {
    return [view.getUint32(16), view.getUint32(20)];
  }
  if (type !== 'image/webp' || view.getUint32(0) !== 0x52494646 || view.getUint32(8) !== 0x57454250) return null;
  const chunk = view.getUint32(12);
  if (chunk === 0x5650384c && view.byteLength >= 25 && view.getUint8(20) === 0x2f) {
    const packed = view.getUint32(21, true);
    return [(packed & 0x3fff) + 1, ((packed >>> 14) & 0x3fff) + 1];
  }
  if (view.byteLength < 30) return null;
  if (chunk === 0x56503858) {
    const read24 = (offset) => view.getUint8(offset) | (view.getUint8(offset + 1) << 8) | (view.getUint8(offset + 2) << 16);
    return [read24(24) + 1, read24(27) + 1];
  }
  if (chunk === 0x56503820 && view.getUint8(23) === 0x9d && view.getUint16(24) === 0x012a) {
    return [view.getUint16(26, true) & 0x3fff, view.getUint16(28, true) & 0x3fff];
  }
  return null;
}

export async function compressImage(file) {
  const type = file.type.toLowerCase();
  if (!/^image\/(?:jpeg|png|webp)$/.test(type) || file.size > 6 * 1024 * 1024) {
    throw new Error('请选择 6 MB 以内的 JPEG、PNG 或 WebP 合成图片。');
  }
  const header = file.slice(0, type === 'image/jpeg' ? file.size : 30);
  const dimensions = imageSize(new DataView(await header.arrayBuffer()), type);
  if (!dimensions || dimensions.some((dimension) => dimension < 1)) throw new Error('无法读取图片尺寸，请选择有效的合成图片。');
  if (dimensions[0] * dimensions[1] > 16_000_000) throw new Error('图片超过 1600 万像素，请先缩小。');
  const bitmap = await createImageBitmap(file);
  try {
    if (bitmap.width * bitmap.height > 16_000_000) throw new Error('图片超过 1600 万像素，请先缩小。');
    const scale = Math.min(1, 800 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext('2d');
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const result = canvas.toDataURL('image/jpeg', 0.64);
    if (result.length > 260000) throw new Error('压缩后的图片仍然过大，请缩小后重试。');
    return result;
  } finally { bitmap.close(); }
}
