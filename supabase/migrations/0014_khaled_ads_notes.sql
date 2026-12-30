-- إعلان تبع خالد زي إعلان تبع ضبع بالظبط: الصافي بس، ويشوفه خالد واللي سجله بس
-- net = ضبع، balance = خالد، وأي حاجة تانية = null (إعلان عميل)
create function app.partner(kind text) returns uuid language sql stable security definer set search_path = '' as
$$ select id from app.members where role = 'admin' and private_kind = kind order by created_at limit 1 $$;

drop policy ads_add on app.ads;
drop policy ads_edit on app.ads;
create policy ads_add on app.ads for insert to app_user with check (
  app.is_active() and created_by = app.me() and (owner_id is null or owner_id in (app.partner('net'), app.partner('balance'))));
create policy ads_edit on app.ads for update to app_user
  using ((owner_id is null or owner_id = app.me() or created_by = app.me())
    and (app.is_admin() or (app.is_active() and created_by = app.me() and deleted_at is null)))
  with check ((owner_id is null or (owner_id in (app.partner('net'), app.partner('balance')) and (owner_id = app.me() or created_by = app.me())))
    and (app.is_admin() or (app.is_active() and created_by = app.me() and deleted_at is null)));

-- ملاحظات على الإعلان. بتفضل في الداشبورد عند كل شريك لحد ما يراجعها بنفسه
create table app.ad_notes (
  id uuid primary key default gen_random_uuid(),
  ad_id uuid not null references app.ads(id),
  body text not null check (length(trim(body)) between 1 and 1000),
  created_by uuid not null default app.me() references app.members(id),
  at timestamptz not null default now()
);
create index on app.ad_notes (ad_id, at);
create table app.note_reviews (
  note_id uuid not null references app.ad_notes(id) on delete cascade,
  member_id uuid not null default app.me() references app.members(id),
  at timestamptz not null default now(),
  primary key (note_id, member_id)
);
alter table app.ad_notes enable row level security;
alter table app.note_reviews enable row level security;
-- اللي يشوف الإعلان يشوف ملاحظاته
grant select, insert (ad_id, body), delete on app.ad_notes to app_user;
create policy notes_read on app.ad_notes for select to app_user using (exists (select 1 from app.ads a where a.id = ad_id));
create policy notes_add on app.ad_notes for insert to app_user with check (created_by = app.me()
  and exists (select 1 from app.ads a where a.id = ad_id and (a.created_by = app.me() or app.is_admin())));
grant select, insert (note_id), delete on app.note_reviews to app_user;
create policy note_reviews_read on app.note_reviews for select to app_user using (exists (select 1 from app.ad_notes n where n.id = note_id));
create policy note_reviews_add on app.note_reviews for insert to app_user with check (app.is_admin() and member_id = app.me()
  and exists (select 1 from app.ad_notes n where n.id = note_id));
create policy note_reviews_del on app.note_reviews for delete to app_user using (app.is_admin() and member_id = app.me());
-- اللي كتبها يمسحها لو لسه محدش راجعها
create function app.note_reviewed(note uuid) returns boolean language sql stable security definer set search_path = '' as
$$ select exists (select 1 from app.note_reviews where note_id = note) $$;
create policy notes_del on app.ad_notes for delete to app_user using (app.is_active() and created_by = app.me() and not app.note_reviewed(id));
