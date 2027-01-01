-- تاريخ انتهاء الإعلان في برايفت ضبع. مش لازم يتكتب
alter table app.private_entries add column ends_on date;
alter table app.private_entries add constraint private_ends_after check (ends_on is null or ends_on >= date);
