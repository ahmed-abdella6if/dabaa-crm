-- تبديل الإعلان بنفس فلوس العميل: القديم بيتحفظ هنا بصرفه، والإعلان نفسه بياخد بيانات الجديد
alter table app.ads add column post_url text check (post_url ~ '^https?://');
grant insert (post_url), update (post_url) on app.ads to app_user;

create table app.ad_swaps (
  id uuid primary key default gen_random_uuid(),
  ad_id uuid not null references app.ads(id),
  at timestamptz not null default now(),
  -- القديم صرف كام: اللي الموظف كتبه، أو اللي في الشيت لو أكبر
  spend numeric(12,2) not null check (spend >= 0),
  -- القديم زي ما كان، عشان السجل وعشان نقدر نرجّع التبديل
  name text not null,
  caption text,
  post_url text,
  days integer not null,
  stopped_on date,
  prev_spend numeric(12,2),
  created_by uuid not null default app.me() references app.members(id)
);
create index on app.ad_swaps (ad_id, at);
alter table app.ad_swaps enable row level security;
grant select, insert (ad_id, spend, name, caption, post_url, days, stopped_on, prev_spend), delete on app.ad_swaps to app_user;
create policy swaps_read on app.ad_swaps for select to app_user using (exists (select 1 from app.ads a where a.id = ad_id));
create policy swaps_add on app.ad_swaps for insert to app_user with check (created_by = app.me()
  and exists (select 1 from app.ads a where a.id = ad_id and (a.created_by = app.me() or app.is_admin())));
create policy swaps_del on app.ad_swaps for delete to app_user
  using (exists (select 1 from app.ads a where a.id = ad_id and (a.created_by = app.me() or app.is_admin())));

-- حملات الإعلان القديم. من غيرها = الحملة الحالية
alter table app.campaigns add column swap_id uuid references app.ad_swaps(id) on delete set null;
create index on app.campaigns (swap_id);
grant update (swap_id) on app.campaigns to app_user;

alter table app.files drop constraint files_kind_check;
alter table app.files add constraint files_kind_check check (kind in ('activation','transfer','withdrawal','private','swap'));

create or replace view app.ads_v with (security_invoker = true) as
select a.id, a.number, a.name, a.client_phone, a.caption, a.client_type,
  a.transferred::float8 as transferred, a.net::float8 as net, a.spend::float8 as spend,
  a.days, a.start_date, a.stopped_on, a.completed_at, a.ad_account_id, a.created_by, a.created_at,
  app.member_name(a.created_by) as created_by_name,
  acc.name as account_name,
  case when a.completed_at is not null then 'done'
       when a.stopped_on is not null or app.today() >= a.start_date + a.days then 'waiting'
       else 'active' end as status,
  least(a.days, greatest(0, a.start_date + a.days - app.today())) as remaining,
  greatest(coalesce(a.spend, 0) - a.net, 0)::float8 as over,
  (a.transferred - a.net - greatest(coalesce(a.spend, 0) - a.net, 0))::float8 as profit,
  a.post_url
from app.ads a
left join app.ad_accounts acc on acc.id = a.ad_account_id
where a.deleted_at is null;
