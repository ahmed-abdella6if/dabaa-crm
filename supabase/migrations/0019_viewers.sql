-- المشاهد: يشوف الإعلانات الشغالة ونتايجها بس. ميكتبش حاجة، وميشوفش المحول ولا الصافي ولا المكسب
alter table app.members drop constraint members_role_check;
alter table app.members add constraint members_role_check check (role in ('admin','staff','viewer'));
alter table app.members add constraint members_viewer_check check (role <> 'viewer' or (slug is not null and phone is not null));

-- كل صلاحيات الفريق بتعدي من الدالتين دول، فالمشاهد مقفول من كل الجداول
create or replace function app.is_active() returns boolean language sql stable security definer set search_path = '' as
$$ select exists (select 1 from app.members where id = app.me() and active and role <> 'viewer') $$;
create or replace function app.sees_all() returns boolean language sql stable security definer set search_path = '' as
$$ select exists (select 1 from app.members where id = app.me() and active and (role = 'admin' or (role = 'staff' and sees_all))) $$;

grant update (role) on app.members to app_user;
drop policy members_add on app.members;
drop policy members_edit on app.members;
create policy members_add on app.members for insert to app_user with check (app.is_admin() and role in ('staff','viewer'));
create policy members_edit on app.members for update to app_user
  using (app.is_admin() and role in ('staff','viewer')) with check (app.is_admin() and role in ('staff','viewer'));

-- الباب الوحيد للمشاهد. البرايفت بره، وأعمدة الفلوس مش راجعة أصلًا
create function app.watch_ads() returns table (id uuid, number integer, name text, account text, phone text, post_url text,
  start_date date, days integer, remaining integer, running boolean, spend float8, results json, updated_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select x.* from (
    select a.id, a.number, a.name, acc.name, a.client_phone, a.post_url, a.start_date, a.days,
      least(a.days, greatest(0, a.start_date + a.days - app.today())), c.running, a.spend::float8, coalesce(r.results, '[]'::json), c.at
    from app.ads a left join app.ad_accounts acc on acc.id = a.ad_account_id
    left join lateral (select bool_or(k.running) as running, max(k.updated_at) as at
      from app.campaigns k where k.ad_id = a.id and k.link = 'ad' and k.swap_id is null) c on true
    left join lateral (select json_agg(json_build_object('type', t.result_type, 'results', t.results, 'cost', t.spend / nullif(t.results, 0)) order by t.spend desc) as results
      from (select k.result_type, sum(k.results)::float8 as results, sum(k.spend)::float8 as spend from app.campaigns k
        where k.ad_id = a.id and k.link = 'ad' and k.swap_id is null and k.results is not null group by 1) t) r on true
    where a.owner_id is null and a.deleted_at is null and a.completed_at is null
      and ((a.stopped_on is null and app.today() < a.start_date + a.days) or c.running)
    union all
    -- شغالة على ميتا ورقمها متسجل، ولسه ملهاش إعلان
    select c.id, null, c.name, acc.name, coalesce(c.phone_fix, c.phone), null, null, null, null, true, c.spend::float8,
      case when c.results is null then '[]'::json else json_build_array(json_build_object('type', c.result_type, 'results', c.results::float8, 'cost', (c.spend / nullif(c.results, 0))::float8)) end, c.updated_at
    from app.campaigns c join app.ad_accounts acc on acc.id = c.ad_account_id
    where c.link is null and c.running and not acc.ours and coalesce(c.phone_fix, c.phone) is not null
  ) x (id, number, name, account, phone, post_url, start_date, days, remaining, running, spend, results, updated_at)
  where exists (select 1 from app.members m where m.id = app.me() and m.active and m.role = 'viewer')
  order by x.start_date desc nulls first, x.number desc
$$;
revoke all on function app.watch_ads() from public;
grant execute on function app.watch_ads() to app_user;

-- ضبع بيسجل إعلانات لخالد وبيشوف اللي سجله، بس كلود بتاعه لأ
drop policy ads_read on app.ads;
create policy ads_read on app.ads for select to app_user using (
  (owner_id is null or owner_id = app.me() or (created_by = app.me() and current_setting('app.claude', true) is distinct from '1'))
  and (app.is_admin() or (deleted_at is null and app.is_active() and (created_by = app.me() or app.sees_all()))));
