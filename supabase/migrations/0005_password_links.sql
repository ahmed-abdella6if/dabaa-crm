-- لينك لمرة واحدة، صاحب الحساب يختار منه الباسورد بنفسه. مفيش صلاحية لأي حد عليه غير السيرفر
create table app.password_links (
  token_hash text primary key,
  member_id uuid not null unique references app.members(id) on delete cascade,
  expires_at timestamptz not null default now() + interval '7 days'
);
alter table app.password_links enable row level security;
