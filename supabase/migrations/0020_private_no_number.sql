-- إعلان تبع ضبع أو خالد ملوش رقم تفعيلة. إعلان العميل لازم له رقم
alter table app.ads alter column number drop not null;
alter table app.ads add constraint ads_client_number check (owner_id is not null or number is not null);
