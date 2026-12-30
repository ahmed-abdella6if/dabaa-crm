-- إعلان تبع ضبع: الموظف بيسجله بالصافي بس. بره حسابات الشركة، ويشوفه ضبع واللي سجله بس
create function app.dab3() returns uuid language sql stable security definer set search_path = '' as
$$ select id from app.members where role = 'admin' and private_kind = 'net' order by created_at limit 1 $$;

alter table app.ads add column owner_id uuid references app.members(id); -- null = إعلان عميل للشركة
alter table app.ads add constraint private_net_only check (owner_id is null or transferred is null);
create index on app.ads (owner_id) where owner_id is not null;
grant insert (owner_id), update (owner_id) on app.ads to app_user;

drop policy ads_read on app.ads;
drop policy ads_add on app.ads;
drop policy ads_edit on app.ads;
create policy ads_read on app.ads for select to app_user using (
  (owner_id is null or owner_id = app.me() or created_by = app.me())
  and (app.is_admin() or (deleted_at is null and app.is_active() and (created_by = app.me() or app.sees_all()))));
create policy ads_add on app.ads for insert to app_user with check (
  app.is_active() and created_by = app.me() and (owner_id is null or owner_id = app.dab3()));
create policy ads_edit on app.ads for update to app_user
  using ((owner_id is null or owner_id = app.me() or created_by = app.me())
    and (app.is_admin() or (app.is_active() and created_by = app.me() and deleted_at is null)))
  with check ((owner_id is null or (owner_id = app.dab3() and (owner_id = app.me() or created_by = app.me())))
    and (app.is_admin() or (app.is_active() and created_by = app.me() and deleted_at is null)));

-- حملة مربوطة بإعلان تبع ضبع متظهرش للشريك
create function app.others_ad(ad uuid) returns boolean language sql stable security definer set search_path = '' as
$$ select exists (select 1 from app.ads where id = ad and owner_id <> app.me()) $$;
drop policy campaigns_read on app.campaigns;
drop policy campaigns_edit on app.campaigns;
create policy campaigns_read on app.campaigns for select to app_user
  using (app.is_admin() and (private_owner is null or private_owner = app.me()) and not app.others_ad(ad_id));
create policy campaigns_edit on app.campaigns for update to app_user
  using (app.is_admin() and (private_owner is null or private_owner = app.me()) and not app.others_ad(ad_id))
  with check (app.is_admin() and (private_owner is null or private_owner = app.me()) and not app.others_ad(ad_id));

create or replace function app.ad_campaigns(ad uuid) returns table (id uuid, name text, running boolean, spend float8, results float8, result_type text)
language sql stable security definer set search_path = '' as $$
  select c.id, c.name, c.running, c.spend::float8, c.results::float8, c.result_type
  from app.campaigns c join app.ads a on a.id = c.ad_id
  where c.ad_id = ad and c.link = 'ad' and c.swap_id is null
    and (a.owner_id is null or a.owner_id = app.me() or a.created_by = app.me())
    and (app.is_admin() or (a.deleted_at is null and app.is_active() and (a.created_by = app.me() or app.sees_all())))
  order by c.running desc, c.spend desc
$$;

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
  a.post_url,
  a.owner_id
from app.ads a
left join app.ad_accounts acc on acc.id = a.ad_account_id
where a.deleted_at is null;
