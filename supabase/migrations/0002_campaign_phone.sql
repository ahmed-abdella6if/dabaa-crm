-- رقم العميل من اسم الحملة، وتصليحه من الموقع، ومتابعة الحملة لو اسمها اتغير
alter table app.campaigns
  add column phone text,                              -- اللي اتقرا من اسم الحملة
  add column phone_fix text check (phone_fix ~ '^\d{8,15}$'),  -- اللي اتصلح من الموقع، وهو الأولى
  add column meta_id text,                            -- Campaign ID لو العمود موجود في الشيت
  add column created_at timestamptz not null default now(),
  -- أرقام أول مرة ظهرت فيها، عشان نعرف حملة جديدة من حملة اسمها اتغير
  add column first_spend numeric(12,2),
  add column first_impressions bigint;
update app.campaigns set created_at = updated_at, first_spend = spend, first_impressions = impressions;
create index on app.campaigns ((coalesce(phone_fix, phone)));
grant update (phone_fix) on app.campaigns to app_user;
