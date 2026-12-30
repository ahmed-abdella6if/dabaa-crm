-- كل تعديل كلود عمله على الموقع. صاحبه بس اللي يشوفه، ومحدش يعدّله أو يمسحه
create table app.claude_log (
  id bigint generated always as identity primary key,
  member_id uuid not null default app.me() references app.members(id),
  what text not null,
  at timestamptz not null default now()
);
create index on app.claude_log (member_id, id desc);
alter table app.claude_log enable row level security;
grant select, insert (what) on app.claude_log to app_user;
create policy own_read on app.claude_log for select to app_user using (member_id = app.me() and app.is_admin());
create policy own_add on app.claude_log for insert to app_user with check (member_id = app.me() and app.is_admin());
