-- حساب إعلاني لإعلانات الشركة نفسها: كل حملاته "إعلاناتنا" من غير ما حد يعلّم عليها
alter table app.ad_accounts add column ours boolean not null default false;
-- اللي الحملة صرفته قبل أول شيت: بيظهر بس، ومبيتخصمش من المكسب
alter table app.campaigns add column old_spend numeric(12,2);
-- سطر لكل حملة في كل شهر، بصرف الشهر ده بس. من غيرها = سطر مكتوب بالإيد
alter table app.our_ads add column campaign_id uuid references app.campaigns(id) on delete set null;
create index on app.our_ads (campaign_id);
