import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
const endpoint='https://qinghe-env-d0gzjtmlc3ed3d7bc-1511310047.ap-shanghai.app.tcloudbase.com/zhixun-service';
const origin='https://zhixun-qinghe-env-d0gzjtmlc3ed3d7bc.webapps.tcloudbase.com';
const batch='zxqa_'+randomBytes(6).toString('hex');
const password=randomBytes(24).toString('hex');
async function call(token,path,method='GET',body={},expected=200) {
  const response=await fetch(endpoint,{method:'POST',headers:{Origin:origin,'Content-Type':'application/json',
    ...(token?{'X-Zhixun-Session':token}:{})},body:JSON.stringify({path,method,body})});
  const data=await response.json();
  assert.equal(response.status,expected,path+' '+(data.detail||data.code||''));
  assert.equal(response.headers.get('access-control-allow-origin'),origin);
  return data;
}
const testPhoto='data:image/jpeg;base64,'+readFileSync(new URL('../tests/sample.jpg',import.meta.url)).toString('base64');
console.log('Synthetic run:',batch);
const preflight=await fetch(endpoint,{method:'OPTIONS',headers:{Origin:origin,'Access-Control-Request-Method':'POST','Access-Control-Request-Headers':'content-type,x-zhixun-session'}});
assert.ok(preflight.ok);
assert.equal((await call('', '/api/meta')).demo,false);
await call('','/api/items','GET',{},401);
const accounts=[];
let item;
try {
  for (const suffix of ['finder','owner']) accounts.push((await call('','/api/auth/register','POST',{name:batch+suffix,password})).session);
  const [finder,owner]=accounts;
  const make={kind:'found',location_name:'图书馆总馆',overrides:{title:'智寻联调测试物品',category_l1:'其他'},submission_id:randomUUID(),image_keys:[testPhoto]};
  item='/api/items/'+(await call(finder,'/api/items','POST',make)).id;
  assert.equal((await call(finder,'/api/items','POST',make)).id,item.split('/').pop());
  const shared=await call(owner,item);
  assert.ok((await call(owner,'/api/items')).items.some(row=>item.endsWith(row.id)));
  assert.equal((await call(owner,shared.cover_url)).src,testPhoto);
  await call(owner,'/api/admin/overview','GET',{},403);
  const conversation=await call(owner,'/api/conversations','POST',{item_id:shared.id});
  const chat='/api/conversations/'+conversation.id;
  await call(owner,chat+'/messages','POST',{body:'验收消息：已找到这条线索。'});
  assert.ok((await call(finder,chat)).messages.some(message=>message.body.includes('验收消息')));
  const claim='/api/claims/'+(await call(owner,item+'/claims','POST')).claim_id;
  await call(owner,claim+'/answers','POST',{answers:[{question_id:'detail',answer:'用于验收的蓝色印记'}],evidence_keys:[testPhoto]});
  const seen=await call(finder,claim);
  assert.equal((await call(finder,seen.evidence_images[0])).src,testPhoto);
  await call(owner,seen.evidence_images[0],'GET',{},404);
  assert.ok((await call(finder,'/api/inbox')).unread>0);
  await call(finder,claim+'/review','POST',{approve:true});
  await call(finder,seen.evidence_images[0],'GET',{},404);
  const {handover_code}=await call(owner,claim);
  assert.match(handover_code,/^\d{6}$/);
  assert.equal((await call(finder,claim+'/handover','POST',{code:handover_code})).status,'closed');
  const relog=(await call('','/api/auth/login','POST',{name:batch+'owner',password})).session;
  assert.equal((await call(relog,claim)).status,'closed');
  await call(relog,'/api/auth/logout','POST');
  await call(relog,'/api/claims','GET',{},401);
  console.log('PASS two accounts, idempotency, shared search, photos, claim evidence permissions, inbox, handover and new login.');
} finally {
  if (item && accounts[0]) await call(accounts[0],item,'DELETE');
  for (const token of accounts) await call(token,'/api/auth/logout','POST');
}
