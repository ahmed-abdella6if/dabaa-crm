-- شيت البرايفت: كل حساب إعلاني لوحده. '' = اترفع قبل ما نسأل على الحساب
alter table app.private_campaigns add column account text not null default '';
alter table app.private_campaigns drop constraint private_campaigns_pkey;
alter table app.private_campaigns add primary key (owner_id, account, key);

-- إعلاناتنا المكتوبة بالإيد: spend = كود فوري اللي اتدفع. الحملة اللي ليها كود، صرفها من الشيت بيظهر بس ومبيتخصمش تاني
alter table app.our_ads add column campaign_name text;
alter table app.our_ads add column campaign_key text;
create index on app.our_ads (campaign_key) where campaign_key is not null;
