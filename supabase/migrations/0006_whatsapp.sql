-- إعدادات الشركة: سطر واحد. رقم الواتساب اللي طلبات العملاء بتروح عليه
create table app.settings (
  id boolean primary key default true check (id),
  whatsapp text
);
insert into app.settings default values;
alter table app.settings enable row level security;
grant select, update (whatsapp) on app.settings to app_user;
create policy settings_read on app.settings for select to app_user using (app.is_admin());
create policy settings_edit on app.settings for update to app_user using (app.is_admin()) with check (app.is_admin());
