-- ميزانية الحملة وتواريخها زي ما هي مكتوبة في شيت Ads Manager
alter table app.campaigns
  add column budget numeric(12,2),
  add column budget_type text check (budget_type in ('daily','lifetime')),
  add column starts_on date,
  add column ends_on date;
