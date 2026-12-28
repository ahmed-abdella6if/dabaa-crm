-- الجداول في schema لوحدها (app) مش public، عشان Supabase REST ميوصلهاش خالص.
-- الموقع بيدخل بصلاحية app_user لكل طلب، والـ RLS هي اللي بتقرر مين يشوف إيه.
create schema app;
create role app_user nologin;
grant app_user to current_user;
grant usage on schema app to app_user;

create function app.today() returns date language sql stable as
$$ select (now() at time zone 'Africa/Cairo')::date $$;

-- ---------- الناس ----------
create table app.members (
  id uuid primary key default gen_random_uuid(),
  role text not null check (role in ('admin','staff')),
  name text not null,
  slug text unique check (slug ~ '^[a-z0-9][a-z0-9-]{1,29}$'),
  phone text,
  email text unique,
  password_hash text,
  -- شكل صفحة البرايفت: net = اسم وصافي (ضبع)، balance = حول كام وصرف كام (خالد)
  private_kind text not null default 'net' check (private_kind in ('net','balance')),
  sees_all boolean not null default false,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  check (role <> 'staff' or (slug is not null and phone is not null)),
  check (role <> 'admin' or (email is not null and password_hash is not null))
);

create table app.sessions (
  token_hash text primary key,
  member_id uuid not null references app.members(id) on delete cascade,
  expires_at timestamptz not null
);

create table app.attempts (
  key text not null,
  at timestamptz not null default now()
);
create index on app.attempts (key, at);

create function app.me() returns uuid language sql stable as
$$ select nullif(current_setting('app.member_id', true), '')::uuid $$;

create function app.is_admin() returns boolean language sql stable security definer set search_path = '' as
$$ select exists (select 1 from app.members where id = app.me() and role = 'admin' and active) $$;

create function app.is_active() returns boolean language sql stable security definer set search_path = '' as
$$ select exists (select 1 from app.members where id = app.me() and active) $$;

create function app.sees_all() returns boolean language sql stable security definer set search_path = '' as
$$ select exists (select 1 from app.members where id = app.me() and active and (role = 'admin' or sees_all)) $$;

create function app.member_name(m uuid) returns text language sql stable security definer set search_path = '' as
$$ select name from app.members where id = m $$;

-- ---------- شغل الوكالة ----------
create table app.ad_accounts (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  active boolean not null default true
);

create sequence app.ad_number_seq start 762;

create table app.ads (
  id uuid primary key default gen_random_uuid(),
  number integer not null unique default nextval('app.ad_number_seq'),
  name text not null check (length(trim(name)) > 0),
  client_phone text,
  caption text,
  client_type text not null check (client_type in ('new','old')),
  transferred numeric(12,2) check (transferred > 0),          -- null = محولش
  net numeric(12,2) not null check (net > 0),
  days integer not null check (days between 1 and 365),
  start_date date not null default app.today(),
  ad_account_id uuid references app.ad_accounts(id),
  stopped_on date,                                            -- وقف قبل ميعاده
  spend numeric(12,2) check (spend >= 0),
  completed_at timestamptz,
  created_by uuid not null default app.me() references app.members(id),
  created_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index on app.ads (start_date);
create index on app.ads (client_phone);
create index on app.ads (created_by);

create table app.ad_reviews (
  ad_id uuid not null references app.ads(id) on delete cascade,
  member_id uuid not null default app.me() references app.members(id),
  at timestamptz not null default now(),
  primary key (ad_id, member_id)
);

-- لو المحول أو الصافي اتغير، المراجعة بتتشال
create function app.reset_reviews() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.transferred is distinct from old.transferred or new.net is distinct from old.net then
    delete from app.ad_reviews where ad_id = new.id;
  end if;
  return new;
end $$;
create trigger ads_reset_reviews after update on app.ads
  for each row execute function app.reset_reviews();

create table app.our_ads (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  spend numeric(12,2) not null default 0 check (spend >= 0),
  date date not null default app.today(),
  created_at timestamptz not null default now()
);

create table app.obligations (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  category text not null check (category in ('salary','rent','bills','other')),
  amount numeric(12,2) not null check (amount > 0),
  date date not null default app.today(),
  created_at timestamptz not null default now()
);

create table app.savings (
  id uuid primary key default gen_random_uuid(),
  person text not null,
  amount numeric(12,2) not null check (amount > 0),
  date date not null default app.today(),
  created_at timestamptz not null default now()
);

-- ---------- البرايفت: لصاحبه بس ----------
create table app.private_entries (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default app.me() references app.members(id),
  name text not null,
  net numeric(12,2) check (net >= 0),
  transferred numeric(12,2) check (transferred >= 0),
  spent numeric(12,2) check (spent >= 0),
  date date not null default app.today(),
  created_at timestamptz not null default now()
);
create index on app.private_entries (owner_id, date);

-- ---------- الاسكرينات: مبتتمسحش ----------
create table app.files (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('activation','transfer','withdrawal','private')),
  ad_id uuid references app.ads(id),
  -- من غير foreign key: الصورة بتفضل حتى لو السطر اتمسح
  private_entry_id uuid,
  owner_id uuid references app.members(id),
  path text not null unique,
  mime text not null,
  uploaded_by uuid not null default app.me() references app.members(id),
  created_at timestamptz not null default now(),
  check ((kind = 'private') = (owner_id is not null)),
  check ((kind = 'private') = (ad_id is null))
);
create index on app.files (ad_id, kind, created_at desc);
create index on app.files (private_entry_id);

-- ---------- شيت ميتا ----------
create table app.sheet_uploads (
  id uuid primary key default gen_random_uuid(),
  ad_account_id uuid not null references app.ad_accounts(id),
  source text not null check (source in ('site','claude')),
  uploaded_by uuid references app.members(id),
  at timestamptz not null default now(),
  data_until date,
  campaigns integer not null,
  spent_since numeric(12,2) not null default 0
);
create index on app.sheet_uploads (ad_account_id, at desc);

create table app.campaigns (
  id uuid primary key default gen_random_uuid(),
  ad_account_id uuid not null references app.ad_accounts(id),
  key text not null,                 -- الاسم بعد التوحيد
  name text not null,
  running boolean not null default true,
  spend numeric(12,2) not null default 0,
  prev_spend numeric(12,2),
  prev_at timestamptz,
  results numeric(14,2),
  result_type text,
  reach bigint,
  impressions bigint,
  updated_at timestamptz not null default now(),
  link text check (link in ('ad','ours','private')),
  ad_id uuid references app.ads(id),
  our_ad_id uuid references app.our_ads(id) on delete set null,
  private_owner uuid references app.members(id),
  unique (ad_account_id, key),
  check ((link = 'ad') is not distinct from (case when link is null then null else ad_id is not null end)),
  check (link is distinct from 'private' or private_owner is not null)
);
create index on app.campaigns (ad_id);

create table app.claude_tokens (
  id uuid primary key default gen_random_uuid(),
  token_hash text not null unique,
  created_by uuid not null references app.members(id),
  created_at timestamptz not null default now(),
  last_used_at timestamptz,
  revoked_at timestamptz
);

-- ---------- حسابات كل إعلان ----------
create view app.ads_v with (security_invoker = true) as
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
  (a.transferred - a.net - greatest(coalesce(a.spend, 0) - a.net, 0))::float8 as profit
from app.ads a
left join app.ad_accounts acc on acc.id = a.ad_account_id
where a.deleted_at is null;

-- ---------- الصلاحيات ----------
alter table app.members enable row level security;
alter table app.sessions enable row level security;
alter table app.attempts enable row level security;
alter table app.claude_tokens enable row level security;
alter table app.ad_accounts enable row level security;
alter table app.ads enable row level security;
alter table app.ad_reviews enable row level security;
alter table app.our_ads enable row level security;
alter table app.obligations enable row level security;
alter table app.savings enable row level security;
alter table app.private_entries enable row level security;
alter table app.files enable row level security;
alter table app.sheet_uploads enable row level security;
alter table app.campaigns enable row level security;

-- الباسورد متشفر ومحدش يقراه، والأدمن يقدر يعدل الموظفين بس (مش الشريك التاني)
grant select (id, role, name, slug, phone, email, private_kind, sees_all, active, created_at) on app.members to app_user;
grant insert (role, name, slug, phone, sees_all) on app.members to app_user;
grant update (name, slug, phone, sees_all, active) on app.members to app_user;
create policy members_read on app.members for select to app_user using (id = app.me() or app.is_admin());
create policy members_add on app.members for insert to app_user with check (app.is_admin() and role = 'staff');
create policy members_edit on app.members for update to app_user
  using (app.is_admin() and role = 'staff') with check (app.is_admin() and role = 'staff');

grant select on app.ad_accounts to app_user;
grant insert (name), update (name, active) on app.ad_accounts to app_user;
create policy accounts_read on app.ad_accounts for select to app_user using (app.is_active());
create policy accounts_add on app.ad_accounts for insert to app_user with check (app.is_admin());
create policy accounts_edit on app.ad_accounts for update to app_user using (app.is_admin()) with check (app.is_admin());

grant usage on sequence app.ad_number_seq to app_user;
grant select on app.ads, app.ads_v to app_user;
grant insert (name, client_phone, caption, client_type, transferred, net, days, start_date, ad_account_id) on app.ads to app_user;
grant update (name, client_phone, caption, client_type, transferred, net, days, start_date, ad_account_id,
  stopped_on, spend, completed_at, deleted_at) on app.ads to app_user;
create policy ads_read on app.ads for select to app_user
  using (app.is_admin() or (deleted_at is null and app.is_active() and (created_by = app.me() or app.sees_all())));
create policy ads_add on app.ads for insert to app_user with check (app.is_active() and created_by = app.me());
create policy ads_edit on app.ads for update to app_user
  using (app.is_admin() or (app.is_active() and created_by = app.me() and deleted_at is null))
  with check (app.is_admin() or (app.is_active() and created_by = app.me() and deleted_at is null));

grant select, insert (ad_id), delete on app.ad_reviews to app_user;
create policy reviews_read on app.ad_reviews for select to app_user
  using (exists (select 1 from app.ads a where a.id = ad_id));
create policy reviews_add on app.ad_reviews for insert to app_user with check (app.is_admin() and member_id = app.me());
create policy reviews_del on app.ad_reviews for delete to app_user using (app.is_admin() and member_id = app.me());

grant select, insert, update, delete on app.our_ads, app.obligations, app.savings to app_user;
create policy admin_all on app.our_ads to app_user using (app.is_admin()) with check (app.is_admin());
create policy admin_all on app.obligations to app_user using (app.is_admin()) with check (app.is_admin());
create policy admin_all on app.savings to app_user using (app.is_admin()) with check (app.is_admin());

-- البرايفت: صاحبه بس، حتى الشريك التاني لأ
grant select, insert, update, delete on app.private_entries to app_user;
create policy owner_only on app.private_entries to app_user
  using (app.is_admin() and owner_id = app.me()) with check (app.is_admin() and owner_id = app.me());

grant select, insert (kind, ad_id, private_entry_id, owner_id, path, mime) on app.files to app_user;
create policy files_read on app.files for select to app_user using (
  case when kind = 'private' then owner_id = app.me() and app.is_admin()
       else exists (select 1 from app.ads a where a.id = ad_id) end);
create policy files_add on app.files for insert to app_user with check (
  uploaded_by = app.me() and
  case when kind = 'private' then owner_id = app.me() and app.is_admin()
       else exists (select 1 from app.ads a where a.id = ad_id and (a.created_by = app.me() or app.is_admin())) end);

grant select on app.sheet_uploads to app_user;
create policy uploads_read on app.sheet_uploads for select to app_user using (app.is_admin());

-- حملة اتعلّم عليها برايفت بتختفي من عند الشريك التاني
grant select on app.campaigns to app_user;
grant update (link, ad_id, our_ad_id, private_owner) on app.campaigns to app_user;
create policy campaigns_read on app.campaigns for select to app_user
  using (app.is_admin() and (private_owner is null or private_owner = app.me()));
create policy campaigns_edit on app.campaigns for update to app_user
  using (app.is_admin() and (private_owner is null or private_owner = app.me()))
  with check (app.is_admin() and (private_owner is null or private_owner = app.me()));
