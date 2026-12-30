-- إعلان العميل جه على أنهي رقم: main = الأساسي، menna = رقم منة. null = متسجل قبل التقسيمة
alter table app.ads add column line text check (line in ('main', 'menna'));
alter table app.ads add constraint line_company_only check (owner_id is null or line is null);
grant insert (line), update (line) on app.ads to app_user;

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
  a.owner_id,
  a.line
from app.ads a
left join app.ad_accounts acc on acc.id = a.ad_account_id
where a.deleted_at is null;
