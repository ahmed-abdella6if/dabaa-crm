-- حملة شغالة اتسجل رقم عميلها ولسه ملهاش إعلان: تظهر للفريق وسط الإعلانات النشطة بنتايجها
create function app.open_campaigns() returns table (id uuid, name text, ad_account_id uuid, account text, phone text, spend float8, results float8, result_type text)
language sql stable security definer set search_path = '' as $$
  select c.id, c.name, c.ad_account_id, a.name, coalesce(c.phone_fix, c.phone), c.spend::float8, c.results::float8, c.result_type
  from app.campaigns c join app.ad_accounts a on a.id = c.ad_account_id
  where c.link is null and c.running and not a.ours and coalesce(c.phone_fix, c.phone) is not null and app.is_active()
  order by c.created_at desc, c.name
$$;

-- الموظف يسجل الإعلان من الحملة نفسها، فتتربط بيه هو بالذات حتى لو العميل عنده كذا إعلان
create function app.take_campaign(campaign uuid, ad uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if not app.is_active() or not exists (select 1 from app.ads a where a.id = ad and a.deleted_at is null and a.created_by = app.me()) then return false; end if;
  update app.campaigns set link = 'ad', ad_id = ad where id = campaign and link is null;
  return found;
end $$;

revoke all on function app.open_campaigns(), app.take_campaign(uuid, uuid) from public;
grant execute on function app.open_campaigns(), app.take_campaign(uuid, uuid) to app_user;
