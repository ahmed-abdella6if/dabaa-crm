-- الموظف يصلّح رقم العميل على الحملات اللي لسه متسجلتش، من غير ما يشوف الصرف ولا النتايج.
-- دالتين بس بدل ما نفتحله جدول الحملات كله.
create function app.loose_campaigns() returns table (id uuid, name text, account text, phone text, fixed boolean)
language sql stable security definer set search_path = '' as $$
  select c.id, c.name, a.name, coalesce(c.phone_fix, c.phone), c.phone_fix is not null
  from app.campaigns c join app.ad_accounts a on a.id = c.ad_account_id
  where c.link is null and c.running and app.is_active()
  order by coalesce(c.phone_fix, c.phone) is not null, c.name
$$;

create function app.fix_campaign_phone(campaign uuid, new_phone text) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if not app.is_active() then return false; end if;
  update app.campaigns set phone_fix = nullif(new_phone, coalesce(phone, '')) where id = campaign and link is null;
  return found;
end $$;

revoke all on function app.loose_campaigns(), app.fix_campaign_phone(uuid, text) from public;
grant execute on function app.loose_campaigns(), app.fix_campaign_phone(uuid, text) to app_user;
-- التصليح من الدالة بس، لكل الناس
revoke update (phone_fix) on app.campaigns from app_user;
