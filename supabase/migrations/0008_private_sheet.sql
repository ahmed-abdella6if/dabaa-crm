-- شيت البرايفت: كل شريك يرفع شيت إعلاناته الخاصة، ومحدش غيره يشوفه. منفصل تمامًا عن حملات الشركة وحساباتها
create table app.private_campaigns (
  owner_id uuid not null default app.me() references app.members(id),
  key text not null,
  name text not null,
  running boolean not null,
  spend numeric(12,2) not null,
  results numeric(14,2),
  result_type text,
  budget numeric(12,2),
  budget_type text check (budget_type in ('daily','lifetime')),
  ends_on date,
  updated_at timestamptz not null default now(),
  primary key (owner_id, key)
);
alter table app.private_campaigns enable row level security;
grant select, insert, update, delete on app.private_campaigns to app_user;
create policy owner_only on app.private_campaigns to app_user
  using (app.is_admin() and owner_id = app.me()) with check (app.is_admin() and owner_id = app.me());
