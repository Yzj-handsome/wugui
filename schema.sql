create schema if not exists zhixun;
revoke all on schema zhixun from public;
create table if not exists zhixun.accounts (
  name text primary key, id text unique not null, salt text not null, verifier text not null,
  role text not null default 'student' check(role in ('student','desk'))
);
create table if not exists zhixun.sessions (
  digest text primary key, account_id text not null references zhixun.accounts(id) on delete cascade,
  expires timestamptz not null default now() + interval '14 days'
);
create table if not exists zhixun.limits (bucket text primary key, window_start timestamptz not null, hits integer not null);
create table if not exists zhixun.revision (id integer primary key check(id=1), version bigint not null);
insert into zhixun.revision values(1,0) on conflict do nothing;
create table if not exists zhixun.records (collection text not null, key text not null, payload jsonb not null, primary key(collection,key));
create table if not exists zhixun.photos (key text primary key, jpeg bytea not null);

create or replace function zhixun.apply(p jsonb) returns boolean language plpgsql as $$
begin
  update zhixun.revision set version=version+1 where id=1 and version=(p->>'version')::bigint;
  if not found then return false; end if;
  insert into zhixun.records select x->>0,x->>1,x->2 from jsonb_array_elements(p->'writes') x
    on conflict(collection,key) do update set payload=excluded.payload;
  delete from zhixun.records r using jsonb_array_elements(p->'deletes') x where r.collection=x->>0 and r.key=x->>1;
  insert into zhixun.photos select x->>0,decode(x->>1,'base64') from jsonb_array_elements(p->'photos') x;
  delete from zhixun.photos where key in(select jsonb_array_elements_text(p->'removed'));
  return true;
end $$;
revoke all on all tables in schema zhixun from public;
revoke all on all functions in schema zhixun from public;
