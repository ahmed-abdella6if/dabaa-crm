-- حملات إعلان واحد، للي مسموحله يشوف الإعلان نفسه بس. جدول الحملات يفضل مقفول على الموظفين
create function app.ad_campaigns(ad uuid) returns table (id uuid, name text, running boolean, spend float8, results float8, result_type text)
language sql stable security definer set search_path = '' as $$
  select c.id, c.name, c.running, c.spend::float8, c.results::float8, c.result_type
  from app.campaigns c join app.ads a on a.id = c.ad_id
  where c.ad_id = ad and c.link = 'ad' and c.swap_id is null
    and (app.is_admin() or (a.deleted_at is null and app.is_active() and (a.created_by = app.me() or app.sees_all())))
  order by c.running desc, c.spend desc
$$;
revoke all on function app.ad_campaigns(uuid) from public;
grant execute on function app.ad_campaigns(uuid) to app_user;
