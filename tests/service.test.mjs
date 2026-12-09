import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createService } from '../backend/service.mjs';

function memory() {
  const accounts=new Map(), sessions=new Map(), rows=new Map(), photos=new Map();
  let version=0;
  return {
    limit:async()=>true, account:async name=>accounts.get(name),
    register:async data=>{if(accounts.has(data.name)) return false; accounts.set(data.name,data); return true;},
    session:async (hash,id)=>sessions.set(hash,id), logout:async hash=>sessions.delete(hash),
    person:async hash=>sessions.has(hash)?{id:sessions.get(hash),role:'student'}:null,
    snapshot:async()=>({version,records:structuredClone([...rows.values()])}),
    commit:async change=>{
      if (change.version!==version) return false;
      for (const row of change.writes) rows.set(JSON.stringify(row.slice(0,2)),structuredClone(row));
      for (const key of change.deletes) rows.delete(JSON.stringify(key));
      for (const [key,base64] of change.photos) photos.set(key,base64);
      for (const key of change.removed) photos.delete(key);
      version++; return true;
    }, photo:async key=>photos.get(key)
  };
}
const sample='data:image/jpeg;base64,'+(await readFile(new URL('sample.jpg',import.meta.url))).toString('base64');
async function setup(){
  const db=memory(),handler=createService(db);
  const api=(token,path,method='GET',body={})=>handler({path,method,body},token);
  const register=async name=>(await api('','/api/auth/register','POST',{name,password:'example-test-123',role:'desk'})).session;
  return {db,api,a:await register('case_finder'),b:await register('case_owner')};
}
test('account role, password, revocation, and demo isolation',async()=>{
  const {api,a}=await setup();
  assert.equal((await api(a,'/api/auth/me')).role,'student');
  await assert.rejects(api(a,'/api/admin/overview'),{status:403});
  await assert.rejects(api(a,'/api/demo/export'),{status:404});
  await assert.rejects(api('','/api/auth/login','POST',{name:'case_finder',password:'incorrect-password'}),{status:401});
  await api(a,'/api/auth/logout','POST');
  await assert.rejects(api(a,'/api/items'),{status:401});
});
test('simultaneous submissions, media checks and removal on withdrawal',async()=>{
  const {api,a,b}=await setup();
  const post={kind:'found',submission_id:'abc',overrides:{title:'验收纸袋'},image_keys:[sample]};
  await assert.rejects(api(a,'/api/items','POST',{...post,image_keys:['data:image/jpeg;base64,/9j/2Q==']}),{status:422});
  const [first,next]=await Promise.all([api(a,'/api/items','POST',post),api(a,'/api/items','POST',post)]);
  assert.equal(first.id,next.id);
  const list=await api(b,'/api/items');
  assert.equal(list.total,1);
  const photo=list.items[0].cover_url;
  assert.equal((await api(b,photo)).src,sample);
  await assert.rejects(api(b,'/api/items/'+first.id,'DELETE'),{status:403});
  await api(a,'/api/items/'+first.id,'DELETE');
  await assert.rejects(api(b,photo),{status:404});
});
