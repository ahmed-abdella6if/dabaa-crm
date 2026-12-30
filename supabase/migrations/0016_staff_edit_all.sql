-- الموظفين يعدّلوا في إعلانات بعض: اللي معاه sees_all يشوف ويعدّل. إعلانات ضبع وخالد البرايفت لأ، والمسح للإدارة بس
drop policy ads_edit on app.ads;
create policy ads_edit on app.ads for update to app_user
  using ((owner_id is null or owner_id = app.me() or created_by = app.me())
    and (app.is_admin() or (app.is_active() and deleted_at is null and (created_by = app.me() or app.sees_all()))))
  with check ((owner_id is null or (owner_id in (app.partner('net'), app.partner('balance')) and (owner_id = app.me() or created_by = app.me())))
    and (app.is_admin() or (app.is_active() and deleted_at is null and (created_by = app.me() or app.sees_all()))));

-- نفس الحكاية للاسكرينات والتبديل والملاحظات. الإعلان البرايفت مش ظاهر أصلًا في ads لحد غير أصحابه
drop policy files_add on app.files;
create policy files_add on app.files for insert to app_user with check (
  uploaded_by = app.me() and
  case when kind = 'private' then owner_id = app.me() and app.is_admin()
       else exists (select 1 from app.ads a where a.id = ad_id and (a.created_by = app.me() or app.sees_all())) end);
drop policy swaps_add on app.ad_swaps;
drop policy swaps_del on app.ad_swaps;
create policy swaps_add on app.ad_swaps for insert to app_user with check (created_by = app.me()
  and exists (select 1 from app.ads a where a.id = ad_id and (a.created_by = app.me() or app.sees_all())));
create policy swaps_del on app.ad_swaps for delete to app_user
  using (exists (select 1 from app.ads a where a.id = ad_id and (a.created_by = app.me() or app.sees_all())));
drop policy notes_add on app.ad_notes;
create policy notes_add on app.ad_notes for insert to app_user with check (created_by = app.me()
  and exists (select 1 from app.ads a where a.id = ad_id and (a.created_by = app.me() or app.sees_all())));

-- كل الموظفين الحاليين. الإدارة تقدر تقفلها على أي حد من صفحة الفريق
update app.members set sees_all = true where role = 'staff';
