-- كل لينكات البوست اللي اتحطت على الإعلان. الحالي في ads.post_url، والسجل ده بيتكتب لوحده ومحدش يقدر يعدّله
create table app.ad_links (
  id bigint generated always as identity primary key,
  ad_id uuid not null references app.ads(id),
  url text not null,
  at timestamptz not null default now(),
  created_by uuid references app.members(id)
);
create index on app.ad_links (ad_id, id);
alter table app.ad_links enable row level security;
grant select on app.ad_links to app_user;
create policy links_read on app.ad_links for select to app_user using (exists (select 1 from app.ads a where a.id = ad_id));

create function app.log_link() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.post_url is not null and (tg_op = 'INSERT' or new.post_url is distinct from old.post_url) then
    insert into app.ad_links (ad_id, url, created_by) values (new.id, new.post_url, coalesce(app.me(), new.created_by));
  end if;
  return null;
end $$;
revoke all on function app.log_link() from public;
create trigger log_link after insert or update of post_url on app.ads for each row execute function app.log_link();

-- اللي متسجل من قبل
insert into app.ad_links (ad_id, url, at, created_by)
  select ad_id, post_url, prev, created_by from (select s.*, lag(s.at, 1, a.created_at) over (partition by s.ad_id order by s.at) as prev
    from app.ad_swaps s join app.ads a on a.id = s.ad_id) x where post_url is not null order by prev;
insert into app.ad_links (ad_id, url, at, created_by)
  select a.id, a.post_url, coalesce((select max(at) from app.ad_swaps where ad_id = a.id), a.created_at), a.created_by from app.ads a where a.post_url is not null;
