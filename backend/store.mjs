import database from './sql.cjs';
const { sql, argument } = database;
const data = (p) => ' with args as (select ' + argument(p) + ' p) ';
const yes = value => ['true','t',true].includes(value);

export const store = {
  async limit(bucket, max) {
    const rows = await sql(data(bucket) + `, expired as (delete from zhixun.limits using args where window_start<now()-interval '1 day' and bucket<>p#>>'{}') insert into zhixun.limits(bucket,window_start,hits)
      select p#>>'{}',date_trunc('hour',now()),1 from args on conflict(bucket) do update set
      hits=case when zhixun.limits.window_start=excluded.window_start then zhixun.limits.hits+1 else 1 end,
      window_start=excluded.window_start returning hits`);
    return Number(rows[0][0]) <= max;
  },
  async account(name) {
    const rows = await sql(data(name) + "select id,salt,verifier,role from zhixun.accounts,args where name=p#>>'{}'");
    if (!rows.length) return null;
    const [id,salt,verifier,role] = rows[0];
    return { id,salt,verifier,role };
  },
  async register(account) {
    const rows = await sql(data(account) + "insert into zhixun.accounts(name,id,salt,verifier) select p->>'name',p->>'id',p->>'salt',p->>'verifier' from args on conflict do nothing returning id");
    return rows.length > 0;
  },
  async session(digest, id) {
    await sql(data({digest,id}) + ", expired as (delete from zhixun.sessions where expires<=now()) insert into zhixun.sessions(digest,account_id) select p->>'digest',p->>'id' from args");
  },
  async person(digest) {
    const rows = await sql(data(digest) + "select a.id,a.role from zhixun.sessions s join zhixun.accounts a on a.id=s.account_id,args where s.digest=p#>>'{}' and s.expires>now()");
    return rows.length ? { id: rows[0][0], role: rows[0][1] } : null;
  },
  async logout(digest) {
    await sql(data(digest) + "delete from zhixun.sessions using args where digest=p#>>'{}'");
  },
  async snapshot() {
    const [[v,records]] = await sql("select version,coalesce((select jsonb_agg(jsonb_build_array(collection,key,payload) order by collection,key) from zhixun.records),'[]'::jsonb)::text from zhixun.revision where id=1");
    return {version:Number(v),records:JSON.parse(records)};
  },
  async commit(change) { return yes((await sql('select zhixun.apply('+argument(change)+')'))[0][0]); },
  async photo(key) {
    const rows=await sql(data(key) + "select encode(jpeg,'base64') from zhixun.photos,args where key=p#>>'{}'");
    return rows.length ? rows[0][0].replace(/\s/g,'') : null;
  }
};
