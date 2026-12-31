-- رقم التفعيلة بيكتبه اللي بيسجل الإعلان. ميتكررش، ورقم الإعلان الممسوح يرجع متاح
alter table app.ads drop constraint ads_number_key;
create unique index ads_number_live on app.ads (number) where deleted_at is null;
alter table app.ads add constraint ads_number_check check (number between 1 and 999999);
grant insert (number), update (number) on app.ads to app_user;

-- بيشوف كل الإعلانات، حتى البرايفت اللي مش ظاهرة للي بيسجل
create function app.number_taken(n integer, except_ad uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select app.is_active() and exists (select 1 from app.ads where number = n and deleted_at is null and id is distinct from except_ad)
$$;
revoke all on function app.number_taken(integer, uuid) from public;
grant execute on function app.number_taken(integer, uuid) to app_user;
