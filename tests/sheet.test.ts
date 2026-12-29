import { test } from 'node:test';
import assert from 'node:assert/strict';
import { matchCampaign, type AdLite } from '../lib/match.ts';
import { parseCsv, parseFile } from '../lib/sheet.ts';
import { badPhoneIn, money, nameBase, normalizePhone, parseAmount, phoneIn, siteOrigin, withoutPhone } from '../lib/text.ts';

const ad = (p: Partial<AdLite>): AdLite => ({ id: '1', number: 700, name: 'x', caption: null, client_phone: null, ad_account_id: null, done: false, ...p });
const m = (name: string, ads: AdLite[]) => matchCampaign({ name, ad_account_id: 'A' }, ads);

test('أرقام وتليفونات', () => {
  for (const p of ['01012345678', '+20 101 234 5678', '00201012345678', '٠١٠١٢٣٤٥٦٧٨', '1012345678']) assert.equal(normalizePhone(p), '01012345678');
  assert.equal(normalizePhone('123'), null);
  assert.equal(parseAmount('١٬٣٠٠'), 1300);
  assert.equal(parseAmount('1,300.5'), 1300.5);
  assert.equal(parseAmount('abc'), null);
  assert.equal(money(-750), '−750');
  assert.equal(money(-0.2), '0');
});

test('الربط بيمشي بالترتيب', () => {
  const byCap = ad({ id: 'cap', caption: 'عرض الشتا وصل، خصم على كل الجواكت' });
  const byPhone = ad({ id: 'ph', client_phone: '01012345678' });
  assert.equal(m('Instagram post: عرض الشتا وصل، خصم على...', [byCap, byPhone]), 'cap');
  assert.equal(m('Post: عرض الشتا وصل خصم علي كل الجواكت 01012345678', [byCap, byPhone]), 'cap');
  assert.equal(m('مطعم 01012345678', [byCap, byPhone]), 'ph');
  assert.equal(m('773 مطعم', [ad({ id: 'n', number: 773 })]), 'n');
  assert.equal(m('773مطعم', [ad({ id: 'n', number: 773 })]), null);
  assert.equal(m('50% خصم', [ad({ id: 'n', number: 50 })]), null);
  assert.equal(m('محل ملابس', [ad({ id: 'nm', name: 'محل  ملابس' })]), 'nm');
});

test('لو محتار ميربطش غلط', () => {
  const two = [ad({ id: 'a', client_phone: '01012345678' }), ad({ id: 'b', client_phone: '01012345678' })];
  assert.equal(m('01012345678', two), null);
  assert.equal(m('01012345678', [{ ...two[0], done: true }, two[1]]), 'b');
  assert.equal(m('Post: ', [ad({ caption: '' })]), null);
  assert.equal(m('Post: عرض', [ad({ caption: 'عرض الشتا وصل دلوقتي' })]), null);
  assert.equal(m('مطعم', [ad({ name: 'مطعم', ad_account_id: 'B' })]), null);
});

test('شيت عربي، وحملتين بنفس الاسم، وسطر الإجمالي', () => {
  const s = parseCsv('\uFEFFاسم الحملة,توصيل الحملة,النتائج,مؤشر النتيجة,الوصول,مرات الظهور,المبلغ الذي تم إنفاقه (EGP),نهاية إعداد التقارير\n' +
    ',,9,,,,999,2026-12-27\n"أ",active,3,messaging,10,20,"1,000.50",2026-12-27\n"أ",inactive,7,purchase,5,5,100,2026-12-27\n');
  assert.equal(s.rows.length, 1);
  assert.deepEqual({ ...s.rows[0], key: 0 }, { key: 0, name: 'أ', meta_id: null, running: true, spend: 1100.5, results: 3, result_type: 'messages', reach: 15, impressions: 25, budget: null, budget_type: null, starts_on: null, ends_on: null });
  assert.equal(s.dataUntil, '2026-12-27');
  assert.throws(() => parseCsv('a,b\n1,2'), /عمود/);
});

test('ملف xlsx', async () => {
  const { default: write } = await import('write-excel-file/node');
  const v = (value: any) => ({ value });
  const buf = await write([['Campaign name', 'Amount spent (EGP)', 'Reporting ends'].map(v), ['مطعم', 12.5, '2026-12-27'].map(v)] as any).toBuffer();
  const s = await parseFile('x.xlsx', new Uint8Array(buf));
  assert.deepEqual([s.rows[0].name, s.rows[0].spend, s.dataUntil], ['مطعم', 12.5, '2026-12-27']);
});

test('شكل ملف Ads Manager الحقيقي: كابشن بعلامات مخفية، وسطر جديد جوه الاسم', () => {
  const s = parseCsv('"Reporting starts","Reporting ends","Campaign name","Campaign delivery","Attribution setting",Results,"Result indicator","Cost per results","Results ROAS","Result value indicator","Results value","Ad set budget","Ad set budget type","Amount spent (EGP)",Impressions,Reach,Ends,"Results (initial)","Results (initial) indicator"\n' +
    '2026-10-17,2026-12-27,"Post: \u200e""\u200eاستنى بس… شوفت الجاكت ده؟ 😍🔥\u200e""\u200e",active,"7-day click",207,actions:onsite_conversion.messaging_conversation_started_7d,1.38,,,,200,Daily,286.38,9748,7904,2026-12-30,,\n' +
    '2026-10-17,2026-12-27,"Instagram post: Zip-Up Hoodie 💙\nThe perfect blend...",active,"7-day click",83,profile_visit_view,2.1,,,,187.5,Daily,174.63,2490,2124,2026-12-30,,\n' +
    '2026-10-17,2026-12-27,"[24/12/2026] Promoting X",active,"7-day click",867,actions:like,0.53,,,,150,Daily,463.14,8562,4930,2026-12-28,,\n');
  assert.deepEqual(s.rows.map((r) => [r.spend, r.results, r.result_type, r.reach, r.impressions]),
    [[286.38, 207, 'messages', 7904, 9748], [174.63, 83, 'visits', 2124, 2490], [463.14, 867, 'likes', 4930, 8562]]);
  assert.deepEqual(s.rows.map((r) => [r.budget, r.budget_type, r.starts_on, r.ends_on]),
    [[200, 'daily', null, '2026-12-30'], [187.5, 'daily', null, '2026-12-30'], [150, 'daily', null, '2026-12-28']]);
  assert.equal(m(s.rows[0].name, [ad({ caption: 'استنى بس… شوفت الجاكت ده؟ 😍🔥' })]), '1');
  assert.equal(m(s.rows[1].name, [ad({ caption: 'Zip-Up Hoodie 💙\nThe perfect blend of warmth and style' })]), '1');
  assert.equal(m(s.rows[2].name, [ad({ number: 24 })]), null);
});

test('الرقم من اسم الحملة، ومن غير تخمين لو غلط', () => {
  for (const n of ['محل تجربة 01012345678', '01012345678 عالم', 'عالم-01012345678', 'عالم +20 101 234 5678', '773 مطعم 010 1234 5678', 'عالم ٠١٠١٢٣٤٥٦٧٨', 'عالم \u200e01012345678\u200e', 'Post: "x" 00201012345678'])
    assert.equal(phoneIn(n), '01012345678', n);
  for (const n of ['عالم 0101234567', 'عالم 010123456789', 'عالم 0111012345678', 'demo 1', '[24/12/2026] Promoting X', 'Test Brand']) assert.equal(phoneIn(n), null, n);
  assert.deepEqual(['عالم 0101234567', 'عالم 010123456789', 'عالم 01012345678', 'demo 1', '[24/12/2026] X'].map(badPhoneIn), [true, true, false, false, false]);
  assert.equal(withoutPhone('محل تجربة - 01012345678'), 'محل تجربة');
  assert.equal(withoutPhone('demo 1'), 'demo 1');
  assert.equal(withoutPhone('Demo shop 0104444444'), 'Demo shop');
  for (const n of ['تجربة 01012345678', 'تجربة 0101234567', 'تجربة - 010 1234 567', 'تجربة']) assert.equal(nameBase(n), nameBase('تجربة'), n);
  assert.notEqual(nameBase('demo 1'), nameBase('demo 2'));
});

test('الميزانية والتواريخ: اللي مش مكتوب بوضوح مبيتخمنش', () => {
  const s = parseCsv('Reporting starts,Campaign name,Campaign delivery,Amount spent (EGP),Campaign budget,Campaign budget type,Ad set budget,Ad set budget type,Starts,Ends\n' +
    ['a,active,1,Using ad set budget,0,Using ad set budget,0,,Ongoing', 'b,active,1,"1,500",Lifetime,Using campaign budget,0,2026-12-20,2026-12-25', 'c,active,1,,,300,,,',
      'd,active,1,,,100,Daily,2026-12-20,2026-12-25', 'd,active,1,,,50,Daily,2026-12-18,2026-12-28', 'd,inactive,1,,,999,Daily,2026-01-01,2026-02-01',
      'e,active,1,,,100,Daily,,', 'e,active,1,,,Using ad set budget,0,,'].map((r) => '2026-10-17,' + r).join('\n'));
  assert.deepEqual(s.rows.map((r) => [r.name, r.budget, r.budget_type, r.starts_on, r.ends_on]), [
    ['a', null, null, null, null], ['b', 1500, 'lifetime', '2026-12-20', '2026-12-25'], ['c', null, null, null, null],
    ['d', 150, 'daily', '2026-12-18', '2026-12-28'], ['e', null, null, null, null]]);
});

test('اللينكات بدومين الشركة حتى من لينك فيرسل القديم', () => {
  const site = 'https://www.aldab3marketingagency.com';
  assert.equal(siteOrigin('https://dabaa-crm.vercel.app'), site);
  assert.equal(siteOrigin(site), site);
  assert.equal(siteOrigin('http://localhost:3210'), 'http://localhost:3210');
});
