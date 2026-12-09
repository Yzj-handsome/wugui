import { randomBytes, randomUUID, createHash, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { initialState, route } from '../web/js/demo.js';
import { isSensitive } from '../web/js/item-fields.js';

const derive = promisify(scrypt);
const digest = text => createHash('sha256').update(text).digest('hex');
const deny = (status, message) => { throw Object.assign(new Error(message), { status }); };
const media = /^\/api\/media\/(item|claim)\/([a-f0-9-]{36})\/([a-f0-9-]{36})$/;
const recordKey = record => record.id || record.person + ':' + record.key;
const nickname = id => '校园用户 ' + id.slice(-5).toUpperCase();

function validPhoto(bytes) {
  if (bytes.length<12 || bytes.readUInt16BE(0)!==0xffd8 || bytes.readUInt16BE(bytes.length-2)!==0xffd9) return false;
  let offset=2, validFrame=false;
  while (offset+4<bytes.length && bytes[offset]===255) {
    while (bytes[offset]===255) offset++;
    if (offset+3>bytes.length) return false;
    const marker=bytes[offset++], size=bytes.readUInt16BE(offset);
    if (size<2 || offset+size>bytes.length) return false;
    if ([0xc0,0xc1,0xc2].includes(marker) && size>=8) {
      const height=bytes.readUInt16BE(offset+3), width=bytes.readUInt16BE(offset+5);
      validFrame=height>0 && width>0 && height<=4096 && width<=4096 && width*height<=16000000;
    }
    if (marker===0xda) return validFrame;
    offset+=size;
  }
  return false;
}

function restore(rows) {
  const state = initialState(true);
  for (const [group, key, value] of rows) {
    if (!Object.hasOwn(state,group) || group === 'live') throw Error('UnexpectedCollection');
    if (Array.isArray(state[group])) state[group].push(value);
    else state[group][key] = value;
  }
  for (const group of ['reports','notifications']) state[group].sort((a,b)=>b.created_at.localeCompare(a.created_at));
  state.entries.sort((a,b)=>a.date.localeCompare(b.date));
  return state;
}

function entries(state) {
  const rows = new Map();
  for (const [group,values] of Object.entries(state)) {
    if (group === 'live') continue;
    const pairs = Array.isArray(values) ? values.map(value=>[recordKey(value),value]) : Object.entries(values);
    for (const [key,value] of pairs) rows.set(JSON.stringify([group,key]),JSON.stringify(value));
  }
  return rows;
}

function collectPhotos(state) {
  const refs = new Set(), additions = [];
  function storeImage(value, group, id) {
    if (value.startsWith('data:')) {
      const base64 = value.slice('data:image/jpeg;base64,'.length);
      const bytes = Buffer.from(base64,'base64');
      if (!validPhoto(bytes)) deny(422,'请选择有效的 JPEG 图片。');
      value='/api/media/'+group+'/'+id+'/'+randomUUID();
      additions.push([value,base64]);
    }
    if (!media.test(value)) throw Error('InvalidStoredMedia');
    refs.add(value);
    return value;
  }
  for (const item of Object.values(state.items)) {
    for (const image of item.images || []) image.url=storeImage(image.url,'item',item.id);
    item.cover_url=item.images?.[0]?.url || null;
  }
  for (const claim of Object.values(state.claims)) {
    if (claim.evidence) claim.evidence=claim.evidence.map(value=>storeImage(value,'claim',claim.claim_id));
  }
  return {refs,additions};
}

export function createService(store) {
  return async function call({path,method='GET',body={}}, token='') {
    if (typeof path!=='string' || path.length>8192 || !/^\/api\/[a-z]/.test(path) ||
        !['GET','POST','PATCH','DELETE'].includes(method) || !body || typeof body!=='object' || Array.isArray(body)) deny(400,'请求格式无效。');
    const url=new URL(path,'https://zhixun.invalid'), endpoint=url.pathname;
    if (!endpoint.startsWith('/api/')) deny(404,'接口不存在。');
    if (method==='GET' && endpoint==='/api/meta') return route(initialState(true),null,method,url,{});
    if (method==='POST' && ['/api/auth/login','/api/auth/register'].includes(endpoint)) {
      const name=typeof body.name==='string' ? body.name.trim().toLowerCase() : '';
      if (!/^[a-z0-9_]{4,32}$/.test(name) || typeof body.password!=='string' || body.password.length<10 || body.password.length>128)
        deny(422,'账号使用 4–32 位字母、数字或下划线，密码使用 10–128 位字符。');
      const register=endpoint.endsWith('/register');
      if (!(await store.limit(register?'registrations':'logins',register?300:3000)) || !(await store.limit('auth:'+digest(name),45))) deny(429,'尝试过于频繁，请稍后再试。');
      let account=await store.account(name);
      const salt=account?.salt || randomBytes(16).toString('hex');
      const key=await derive(body.password,salt,64);
      if (register) {
        const id='user-'+randomUUID();
        if (account || !await store.register({ name,id,salt,verifier:key.toString('hex') })) deny(409,'这个账号名暂不可用。');
        account={id};
      } else if (!account || !timingSafeEqual(key,Buffer.from(account.verifier,'hex'))) deny(401,'账号或密码不正确。');
      const session=randomBytes(32).toString('hex');
      await store.session(digest(session),account.id);
      return {session};
    }
    const person=/^[0-9a-f]{64}$/.test(token) ? await store.person(digest(token)) : null;
    if (person) person.nickname=nickname(person.id);
    if (method==='GET' && endpoint==='/api/auth/me') return route(initialState(true),person,method,url,{});
    if (!person) deny(401,'请登录智寻账号。');
    if (method==='POST' && endpoint==='/api/auth/logout') { await store.logout(digest(token)); return {ok:true}; }
    if (/^\/api\/(demo\/|auth\/|me\/(karma|redeem))/.test(endpoint)) deny(404,'接口不存在。');
    const reading=method==='GET' || endpoint==='/api/match/preview';
    for (let attempt=0;attempt<5;attempt++) {
      const {version,records}=await store.snapshot();
      const state=restore(records);
      const picture=endpoint.match(media);
      if (picture && method==='GET') {
        const [,group,id]=picture;
        const item=state.items[id];
        const allowed=group==='item'
          ? item && item.status!=='withdrawn' && !isSensitive(item) && item.images.some(image=>image.url===endpoint)
          : route(state,person,'GET',new URL('/api/claims/'+id,url),{}).evidence_images?.includes(endpoint);
        if (!allowed) deny(404,'图片不可用。');
        const jpeg=await store.photo(endpoint);
        if (!jpeg) deny(404,'图片不可用。');
        return {src:'data:image/jpeg;base64,'+jpeg};
      }
      const before=reading ? null : entries(state);
      const previous=reading ? null : collectPhotos(state).refs;
      let result=route(state,person,method,url,body);
      if (!reading) {
        const {refs,additions}=collectPhotos(state);
        const after=entries(state);
        const writes=[], deletes=[];
        for (const [k,v] of after) if (before.get(k)!==v) writes.push([...JSON.parse(k),JSON.parse(v)]);
        for (const k of before.keys()) if (!after.has(k)) deletes.push(JSON.parse(k));
        if ((writes.length||deletes.length) && !await store.commit({version,writes,deletes,photos:additions,removed:[...previous].filter(k=>!refs.has(k))})) continue;
        if (result.item && result.id===result.item.id && additions.length) result.item=route(state,person,'GET',new URL('/api/items/'+result.id,url),{});
      }
      if (result.error) deny(result.status,result.error);
      return result;
    }
    deny(409,'线索刚刚被更新，请刷新后重试。');
  };
}
