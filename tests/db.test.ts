import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { asMember, asSystem, migrate, openLocal, openRemote, type Backend, type Q } from '../lib/db.ts';
import { ingest } from '../lib/ingest.ts';
import { parseCsv } from '../lib/sheet.ts';
import { autolink, claimNew } from '../lib/ingest.ts';
import { claimOld, swapAd, undoSwap } from '../lib/swap.ts';
import { checkPassword, hashPassword } from '../lib/crypto.ts';
import { invited, inviteAdmin, usePasswordLink } from '../lib/invite.ts';
import { cairoToday, normalize, requestText } from '../lib/text.ts';
import { clientBoard } from '../lib/client.ts';
import { ingestPrivate, privateCampaigns } from '../lib/private-sheet.ts';
import { callTool, claudeOwner, TOOLS, type Ctx } from '../lib/claude.ts';
import { addOursAccount, oursAccounts, oursCampaigns, rebookOurs } from '../lib/ours.ts';
import { matchCampaign } from '../lib/match.ts';
import { writeAd, writeEntry, writeNote } from '../lib/ops.ts';
import { adCampaigns, byAccount, counts, daily, dayAds, entries, openCampaigns, pendingNotes, privateEntries, privateLeft, spendBoard, summary, listAds, sheetAccounts, watchAds } from '../lib/data.ts';

let db: Backend, dab3: string, khaled: string, mona: string, mido: string, acc: string;
const as = <T>(id: string, fn: (q: Q) => Promise<T>) => asMember(id, fn, db);
const sys = <T>(fn: (q: Q) => Promise<T>) => asSystem(fn, db);
const denied = (p: Promise<unknown>) => assert.rejects(p, /permission denied|row-level security/);

let typed = 50000; // أرقام التفعيلة اللي بتتكتب في الفورم
const addAd = (who: string, name: string, t: number | null, net: number, extra: Record<string, any> = {}) =>
  as(who, async (q) => (await q<{ id: string; number: number }>(
    `insert into app.ads (name, client_type, transferred, net, days, caption, client_phone, start_date, ad_account_id)
     values ($1,'new',$2,$3,$4,$5,$6,coalesce($7::date, app.today()),$8) returning id, number`,
    [name, t, net, extra.days ?? 5, extra.caption ?? null, extra.phone ?? null, extra.start ?? null, acc]))[0]);
const ad = (id: string) => sys(async (q) => (await q<any>('select * from app.ads_v where id = $1', [id]))[0]);

before(async () => {
  // TEST_DATABASE_URL: نفس الاختبارات من خلال اتصال Postgres عادي زي Supabase (داتابيز فاضية بس)
  const url = process.env.TEST_DATABASE_URL;
  db = url ? await openRemote(url) : await openLocal();
  if (url) await migrate(db);
  await sys(async (q) => {
    const a = (n: string, k: string) => q<{ id: string }>(
      `insert into app.members (role,name,email,password_hash,private_kind) values ('admin',$1,$1||'@x','h',$2) returning id`, [n, k]);
    dab3 = (await a('dab3', 'net'))[0].id;
    khaled = (await a('khaled', 'balance'))[0].id;
    acc = (await q<{ id: string }>(`insert into app.ad_accounts (name) values ('A') returning id`))[0].id;
  });
  const s = (n: string, p: string) => as(khaled, async (q) => (await q<{ id: string }>(
    `insert into app.members (role,name,slug,phone) values ('staff',$1,$1,$2) returning id`, [n, p]))[0].id);
  mona = await s('mona', '01000000001');
  mido = await s('mido', '01000000002');
});
after(() => db.close());

test('الموظف يشوف إعلاناته بس، والشريكين يشوفوا الكل', async () => {
  const a = await addAd(mona, 'mona ad', 1300, 1000);
  const seen = (id: string) => as(id, async (q) => (await q<any>('select id from app.ads_v')).some((r) => r.id === a.id));
  assert.deepEqual([await seen(mona), await seen(mido), await seen(dab3), await seen(khaled)], [true, false, true, true]);
  assert.equal((await as(mido, (q) => q('update app.ads set net = 1 where id = $1 returning id', [a.id]))).length, 0);
  await as(khaled, (q) => q(`update app.members set sees_all = true where id = $1`, [mido]));
  assert.equal(await seen(mido), true);
  assert.equal((await as(mido, (q) => q('update app.ads set net = 1000 where id = $1 returning id', [a.id]))).length, 1);
  await as(khaled, (q) => q(`update app.members set sees_all = false where id = $1`, [mido]));
});

test('البرايفت لصاحبه بس، حتى الشريك لأ', async () => {
  const [p] = await as(dab3, (q) => q<any>(`insert into app.private_entries (name, net) values ('سر', 500) returning id`));
  await as(dab3, (q) => q(`insert into app.files (kind, private_entry_id, owner_id, path, mime) values ('private',$1,$2,'p1','image/webp')`, [p.id, dab3]));
  for (const who of [khaled, mona]) {
    assert.equal((await as(who, (q) => q('select 1 from app.private_entries'))).length, 0);
    assert.equal((await as(who, (q) => q(`select 1 from app.files where kind = 'private'`))).length, 0);
    assert.equal((await as(who, (q) => q('delete from app.private_entries returning id'))).length, 0);
  }
  await denied(as(khaled, (q) => q(`insert into app.private_entries (owner_id, name) values ($1,'x')`, [dab3])));
  assert.equal((await as(dab3, (q) => q('select 1 from app.private_entries'))).length, 1);
});

test('الشريك ميقدرش يغير حساب شريكه ولا يقرا الباسورد', async () => {
  assert.equal((await as(khaled, (q) => q(`update app.members set name = 'x' where id = $1 returning id`, [dab3]))).length, 0);
  await denied(as(khaled, (q) => q('select password_hash from app.members')));
  await denied(as(khaled, (q) => q('select * from app.sessions')));
  await denied(as(khaled, (q) => q('select * from app.claude_tokens')));
  await denied(as(khaled, (q) => q(`insert into app.members (role,name,slug,phone) values ('admin','z','zz','01')`)));
  await denied(as(mona, (q) => q(`insert into app.members (role,name,slug,phone) values ('staff','z','zz','01')`)));
});

test('الموظف ميشوفش صفحات الإدارة، والموقوف ميشوفش حاجة', async () => {
  await as(dab3, async (q) => {
    await q(`insert into app.obligations (name, category, amount) values ('r','rent',100)`);
    await q(`insert into app.savings (person, amount) values ('ضبع',100)`);
    await q(`insert into app.our_ads (name, spend) values ('o',100)`);
  });
  for (const t of ['obligations', 'savings', 'our_ads', 'campaigns', 'sheet_uploads'])
    assert.equal((await as(mona, (q) => q(`select 1 from app.${t}`))).length, 0, t);
  await addAd(mido, 'mido ad', 100, 50);
  await as(dab3, (q) => q('update app.members set active = false where id = $1', [mido]));
  assert.equal((await as(mido, (q) => q('select 1 from app.ads_v'))).length, 0);
  await denied(addAd(mido, 'no', 100, 50));
  await as(dab3, (q) => q('update app.members set active = true where id = $1', [mido]));
});

test('مثال الملف: 1300 وصافي 1000 وصرف 1040 مكسبه 260، والمحولش من غير مكسب', async () => {
  const a = await addAd(mona, 'cafe', 1300, 1000), b = await addAd(mona, 'gym', null, 1000);
  await sys((q) => q('update app.ads set spend = 1040 where id = $1', [a.id]));
  assert.equal((await ad(a.id)).profit, 260);
  assert.equal((await ad(b.id)).profit, null);
});

test('الحالة بتتغير لوحدها', async () => {
  const st = async (sql: string) => sys(async (q) => (await q<{ d: string }>(`select (app.today() ${sql})::text as d`))[0].d);
  const a = await addAd(mona, 's1', 10, 5, { days: 5 });
  assert.deepEqual([(await ad(a.id)).status, (await ad(a.id)).remaining], ['active', 5]);
  const b = await addAd(mona, 's2', 10, 5, { days: 5, start: await st('- 4') });
  assert.deepEqual([(await ad(b.id)).status, (await ad(b.id)).remaining], ['active', 1]);
  const c = await addAd(mona, 's3', 10, 5, { days: 5, start: await st('- 5') });
  assert.equal((await ad(c.id)).status, 'waiting');
  await as(mona, (q) => q('update app.ads set stopped_on = app.today() where id = $1', [a.id]));
  assert.equal((await ad(a.id)).status, 'waiting');
});

test('المراجعة بتتشال لو المحول أو الصافي اتغير بس، وكل واحد يعلّم لنفسه', async () => {
  const a = await addAd(mona, 'rev', 130, 100);
  const n = () => sys(async (q) => (await q('select 1 from app.ad_reviews where ad_id = $1', [a.id])).length);
  for (const w of [dab3, khaled]) await as(w, (q) => q('insert into app.ad_reviews (ad_id) values ($1)', [a.id]));
  assert.equal((await as(dab3, (q) => q('delete from app.ad_reviews where ad_id = $1 returning 1', [a.id]))).length, 1);
  await as(dab3, (q) => q('insert into app.ad_reviews (ad_id) values ($1)', [a.id]));
  await as(mona, (q) => q(`update app.ads set caption = 'x' where id = $1`, [a.id]));
  assert.equal(await n(), 2);
  await as(mona, (q) => q('update app.ads set net = 90 where id = $1', [a.id]));
  assert.equal(await n(), 0);
  await denied(as(mona, (q) => q('insert into app.ad_reviews (ad_id) values ($1)', [a.id])));
});

test('المسح للأدمن بس والصورة بتفضل', async () => {
  const a = await addAd(mona, 'del', 130, 100);
  await as(mona, (q) => q(`insert into app.files (kind, ad_id, path, mime) values ('activation',$1,'f-del','image/webp')`, [a.id]));
  await denied(as(mona, (q) => q('update app.ads set deleted_at = now() where id = $1', [a.id])));
  await denied(as(mona, (q) => q('delete from app.files')));
  assert.equal((await as(khaled, (q) => q('update app.ads set deleted_at = now() where id = $1 returning id', [a.id]))).length, 1);
  assert.equal(await ad(a.id), undefined);
  assert.equal((await sys((q) => q(`select 1 from app.files where path = 'f-del'`))).length, 1);
});

const head = 'Reporting starts,Reporting ends,Campaign name,Campaign delivery,Results,Result indicator,Reach,Impressions,Amount spent (EGP)\n';
const row = (n: string, spend: number, res = 5, type = 'actions:onsite_conversion.messaging_conversation_started_7d') =>
  `2026-12-01,2026-12-27,"${n.replaceAll('"', '""')}",active,${res},${type},100,200,${spend}\n`;

test('الشيت: ربط، تحديث صرف، رفض شيت ناقص، وبرايفت مخفي', async () => {
  const cap = 'قهوتك الصبح علينا، وعرض الفطار لحد الساعة 12 كل يوم';
  const a = await addAd(mona, 'كافيه جديد', 1300, 1000, { caption: cap });
  const b = await addAd(mona, 'جيم', 1300, 1000, { phone: '01012345678' });
  const c = await addAd(mona, 'مطعم', 1300, 1000);
  const up = (csv: string) => sys((q) => ingest(q, parseCsv(head + csv), acc, 'claude', null));
  const r = await up(row('Post: "قهوتك الصبح علينا، وعرض الفطار…"', 500) + row('gym +20 101 234 5678', 420) + row(`${c.number} مطعم`, 1040) + row('غريبة', 330));
  assert.deepEqual([r.matched, r.unmatched, r.to_close], [3, 1, 1]);
  assert.deepEqual([(await ad(a.id)).spend, (await ad(b.id)).spend, (await ad(c.id)).spend], [500, 420, 1040]);
  assert.equal((await ad(c.id)).profit, 260);

  await assert.rejects(up(row('Post: "قهوتك الصبح علينا، وعرض الفطار…"', 20) + row('gym +20 101 234 5678', 10)), /Maximum/);
  assert.equal((await ad(a.id)).spend, 500);

  await up(row('gym +20 101 234 5678', 600));
  assert.equal((await ad(b.id)).spend, 600);
  const [u] = await sys((q) => q<any>('select spent_since::float8 as s from app.sheet_uploads order by at desc limit 1'));
  assert.equal(u.s, 180);

  await as(khaled, (q) => q(`update app.campaigns set link = 'private', private_owner = app.me() where name = 'غريبة'`));
  const sees = (w: string) => as(w, async (q) => (await q(`select 1 from app.campaigns where name = 'غريبة'`)).length);
  assert.deepEqual([await sees(khaled), await sees(dab3)], [1, 0]);
});

const newAcc = async (n: string) => (await sys((q) => q<{ id: string }>('insert into app.ad_accounts (name) values ($1) returning id', [n])))[0].id;
const line = (n: string, spend: number, imp = spend * 10) => `2026-12-01,2026-12-27,"${n}",active,5,actions:like,${imp},${imp},${spend}\n`;
const send = (a: string, csv: string) => sys((q) => ingest(q, parseCsv(head + csv), a, 'site', null));
const camps = (a: string) => sys((q) => q<any>('select name, running, link, spend::float8 as spend, phone, phone_fix, private_owner from app.campaigns where ad_account_id = $1 order by name', [a]));

test('تغيير اسم حملة مربوطة ميحسبش صرفها مرتين', async () => {
  const a = await newAcc('ren');
  const mk = async (n: string, phone: string | null) => (await as(mona, (q) => q<{ id: string }>(
    `insert into app.ads (name, client_type, transferred, net, days, client_phone, ad_account_id) values ($1,'new',1300,1000,5,$2,$3) returning id`, [n, phone, a])))[0].id;
  const one = await mk('سلمى', null), two = await mk('شيلان', '01099999999');
  await send(a, line('سلمى', 200) + line('شيلان', 300) + line('ثابتة', 50));
  // زوّد الرقم على الاسم، والتانية اسمها اتغير خالص بس عليها رقم نفس العميل
  await send(a, line('سلمى 01088888888', 210) + line('اسم تاني 01099999999', 320) + line('ثابتة', 50));
  assert.equal((await ad(one)).spend, 210);
  assert.equal((await ad(two)).spend, 320);
  assert.equal((await camps(a)).length, 3);
});

test('حملة جديدة لنفس العميل بعد القديمة: الصرف بيتجمع حتى لو عدّتها', async () => {
  const a = await newAcc('new');
  const [{ id }] = await as(mona, (q) => q<{ id: string }>(`insert into app.ads (name, client_type, net, days, client_phone, ad_account_id) values ('x','new',1000,5,'01077777777',$1) returning id`, [a]));
  await send(a, line('الأولى 01077777777', 400) + line('ثابتة', 50));
  await send(a, line('التانية 01077777777', 10) + line('ثابتة', 50));
  assert.equal((await ad(id)).spend, 410);
  await send(a, line('التانية 01077777777', 900) + line('ثابتة', 50));
  assert.equal((await ad(id)).spend, 1300);
});

test('الحملة اللي اختفت من الشيت مبقتش شغالة، والشيت الغلط بيترفض', async () => {
  const a = await newAcc('gone');
  await send(a, line('أ', 100) + line('ب', 100) + line('ج', 100));
  await send(a, line('أ', 110) + line('ب', 100));
  assert.deepEqual((await camps(a)).map((c: any) => c.running), [true, true, false]);
  await send(a, line('أ', 110) + line('ب', 100) + line('ج', 100));
  await assert.rejects(send(a, line('حساب تاني', 10)), /الحساب الصح/);
});

test('تصليح الرقم من الموقع بيفضل مع كل شيت، لحد ما يتصلح في ميتا', async () => {
  const a = await newAcc('fix');
  await send(a, line('ديزني 0101234567', 100) + line('ثابتة', 1));
  assert.equal((await camps(a)).find((c: any) => c.name.startsWith('ديزني')).phone, null);
  await denied(as(khaled, (q) => q(`update app.campaigns set phone = '1' where ad_account_id = $1`, [a])));
  const [c0] = (await as(mona, (q) => q<any>('select * from app.loose_campaigns()'))).filter((c) => c.name.startsWith('ديزني'));
  assert.deepEqual(Object.keys(c0).sort(), ['account', 'fixed', 'id', 'name', 'phone']); // من غير صرف
  const fix = (w: string, id: string, p: string) => as(w, async (q) => (await q<any>('select app.fix_campaign_phone($1, $2) as ok', [id, p]))[0].ok);
  assert.equal(await fix(mona, c0.id, '01012345670'), true);
  await assert.rejects(fix(mona, c0.id, 'abc'), /check constraint/);
  await send(a, line('ديزني 0101234567', 120) + line('ثابتة', 1));
  assert.equal((await camps(a)).find((c: any) => c.name.startsWith('ديزني')).phone_fix, '01012345670');
  await send(a, line('ديزني 01012345671', 130) + line('ثابتة', 1));
  const c = (await camps(a)).filter((x: any) => x.name.startsWith('ديزني'));
  assert.deepEqual([c.length, c[0]?.phone ?? null, c[0]?.phone_fix ?? null], [1, '01012345671', null]);
});

test('حملة برايفت اسمها اتغير تفضل برايفت', async () => {
  const a = await newAcc('priv');
  await send(a, line('شغلي', 100) + line('ثابتة', 1));
  await as(khaled, (q) => q(`update app.campaigns set link='private', private_owner=app.me() where name='شغلي'`));
  await send(a, line('شغلي 01066666666', 110) + line('ثابتة', 1));
  assert.equal((await as(dab3, (q) => q(`select 1 from app.campaigns where name like 'شغلي%'`))).length, 0);
  assert.equal((await as(khaled, (q) => q(`select 1 from app.campaigns where name like 'شغلي%'`))).length, 1);
});

test('الموظف ميوصلش من الأرقام للبرايفت ولا المسجل، والموقوف ملوش صلاحية', async () => {
  const a = await newAcc('staff');
  await send(a, line('سر خالد', 100) + line('عادية', 1));
  await as(khaled, (q) => q(`update app.campaigns set link='private', private_owner=app.me() where name='سر خالد'`));
  const names = (w: string) => as(w, async (q) => (await q<any>('select name from app.loose_campaigns()')).map((c) => c.name));
  assert.ok(!(await names(mona)).includes('سر خالد') && !(await names(dab3)).includes('سر خالد'));
  assert.ok((await names(mona)).includes('عادية'));
  const [s] = await sys((q) => q<any>(`select id from app.campaigns where name='سر خالد'`));
  const fix = (w: string) => as(w, async (q) => (await q<any>(`select app.fix_campaign_phone($1, '01012345678') as ok`, [s.id]))[0].ok);
  assert.equal(await fix(mona), false);
  assert.equal((await as(mona, (q) => q('select 1 from app.campaigns'))).length, 0);
  await as(dab3, (q) => q('update app.members set active=false where id=$1', [mido]));
  assert.equal((await names(mido)).length, 0);
});

const mkSwap = async (a: string, name: string, phone: string | null, net = 1000) => (await as(mona, (q) => q<{ id: string }>(
  `insert into app.ads (name, client_type, transferred, net, days, client_phone, ad_account_id, start_date) values ($1,'new',1300,$4,5,$2,$3,app.today()-2) returning id`, [name, phone, a, net])))[0].id;
const doSwap = async (who: string, id: string, spend: number, name: string, days = 3) => {
  const e = await as(who, (q) => swapAd(q, id, { spend, name, caption: null, url: 'https://fb.com/1', days }));
  if (!e) await sys(async (q) => { await claimOld(q, id); await autolink(q); });
  return e;
};

test('تبديل إعلان مربوط بالشيت: الصرف بيتجمع مرة واحدة والمكسب صح', async () => {
  const a = await newAcc('swap1'), id = await mkSwap(a, 'قديم', '01055500001');
  await send(a, line('قديم 01055500001', 380) + line('ثابتة', 50));
  assert.equal((await ad(id)).spend, 380);
  assert.equal(await doSwap(mona, id, 400, 'جديد 01055500001'), null);
  let r = await ad(id);
  assert.deepEqual([r.spend, r.days, r.remaining, r.status, r.name, r.profit], [400, 5, 3, 'active', 'جديد 01055500001', 300]);
  await send(a, line('جديد 01055500001', 100) + line('ثابتة', 50)); // القديم اختفى من الشيت
  assert.equal((await ad(id)).spend, 500);
  await send(a, line('جديد 01055500001', 640) + line('قديم 01055500001', 410) + line('ثابتة', 50)); // القديم رجع برقم أحدث
  r = await ad(id);
  assert.deepEqual([r.spend, r.over, r.profit], [1050, 50, 250]);
  const [full] = await as(mona, (q) => listAds(q, { id }));
  assert.deepEqual([full.swaps.length, full.swaps[0].spend, full.swaps[0].name], [1, 410, 'قديم']);
});

test('التبديل اتسجل متأخر: الجديد كان في الشيت ومربوط قبلها', async () => {
  const a = await newAcc('swap2'), id = await mkSwap(a, 'أول', '01055500002');
  await send(a, line('أول 01055500002', 400) + line('ثابتة', 50));
  await send(a, line('تاني 01055500002', 60) + line('ثابتة', 50));
  assert.equal((await ad(id)).spend, 460);
  await doSwap(mona, id, 400, 'تاني 01055500002');
  assert.equal((await ad(id)).spend, 460);
  await send(a, line('تاني 01055500002', 100) + line('ثابتة', 50));
  assert.equal((await ad(id)).spend, 500);
});

test('تبديل من غير شيت، وتبديلين ورا بعض، والقديم ينزل في الشيت بعدها', async () => {
  const a = await newAcc('swap3'), id = await mkSwap(a, 'ألف', null);
  await doSwap(mona, id, 200, 'باء');
  assert.equal((await ad(id)).spend, 200);
  await doSwap(mona, id, 300, 'جيم');
  assert.equal((await ad(id)).spend, 500);
  await send(a, line('ألف', 190) + line('باء', 320) + line('جيم', 40));
  assert.equal((await ad(id)).spend, 560); // 200 + 320 + 40
  assert.equal((await camps(a)).filter((c: any) => c.link === 'ad').length, 3);
});

test('التبديل بيترجع زي ما كان، والآخر بس', async () => {
  const a = await newAcc('swap4'), id = await mkSwap(a, 'أصلي', '01055500004');
  await send(a, line('أصلي 01055500004', 380) + line('ثابتة', 50));
  await doSwap(mona, id, 400, 'بديل');
  await doSwap(mona, id, 100, 'بديل تالت');
  const swaps = (await as(mona, (q) => listAds(q, { id })))[0].swaps;
  assert.equal(await as(mona, (q) => undoSwap(q, swaps[1].id)), false);
  assert.equal(await as(mido, (q) => undoSwap(q, swaps[0].id)), false);
  for (const s of swaps) { assert.equal(await as(mona, (q) => undoSwap(q, s.id)), true); await sys(autolink); }
  const r = await ad(id);
  assert.deepEqual([r.name, r.days, r.spend], ['أصلي', 5, 380]);
});

test('التبديل لصاحب الإعلان والإدارة بس، وبنفس الاسم مرفوض، والخالص مبيتبدلش', async () => {
  const a = await newAcc('swap5'), id = await mkSwap(a, 'ممنوع', null);
  await as(khaled, (q) => q('update app.members set active=true, sees_all=false where id=$1', [mido]));
  assert.match((await doSwap(mido, id, 1, 'حاجة'))!, /مش موجود/); // مقفول عليه إعلانات زمايله، فمش شايفه أصلًا
  await denied(as(mido, (q) => q(`insert into app.ad_swaps (ad_id, spend, name, days) values ($1, 1, 'x', 1)`, [id])));
  assert.match((await doSwap(mona, id, 1, 'ممنوع 01055500009'))!, /يختلف/);
  assert.equal(await doSwap(khaled, id, 1, 'مسموح للإدارة'), null);
  await as(mona, (q) => q('update app.ads set completed_at=now() where id=$1', [id]));
  assert.match((await doSwap(mona, id, 1, 'بعد ما خلص'))!, /خلص/);
});

test('لينك الباسورد: مرة واحدة، والجديد بيوقف القديم، ومحدش من الفريق يوصله', async () => {
  const mk = () => sys((q) => inviteAdmin(q, 'جديد', 'New@x.test', 'net'));
  const first = await mk(), second = await mk();
  assert.equal(await sys((q) => invited(q, first)), undefined);
  assert.equal((await sys((q) => invited(q, second))).email, 'new@x.test');
  await denied(as(dab3, (q) => q('select * from app.password_links')));
  const hash = await hashPassword('my-own-password');
  const id = await sys((q) => usePasswordLink(q, second, hash));
  assert.ok(id);
  const [m] = await sys((q) => q<any>('select password_hash from app.members where id=$1', [id]));
  assert.equal(await checkPassword('my-own-password', m.password_hash), true);
  assert.equal(await sys((q) => usePasswordLink(q, second, hash)), null);
  const old = await mk();
  await sys((q) => q(`update app.password_links set expires_at = now() - interval '1 minute'`));
  assert.equal(await sys((q) => usePasswordLink(q, old, hash)), null);
});

test('الموظف يرفع شيت من غير ما يشوف الصرف، والحساب المقفول مبيظهرش', async () => {
  const [off] = await sys((q) => q<any>(`insert into app.ad_accounts (name, active) values ('مقفول', false) returning id`));
  const open = await as(mona, sheetAccounts);
  assert.ok(open.some((a) => a.id === acc));
  assert.ok(!open.some((a) => a.id === off.id));
  assert.equal((await as(mona, (q) => q('select 1 from app.campaigns'))).length, 0);
  assert.equal((await as(mona, (q) => q('select 1 from app.sheet_uploads'))).length, 0);
});

test('واتساب الشركة: الشريكين بس يغيّروه، والرسالة فيها بيانات الإعلان', async () => {
  await as(khaled, (q) => q(`update app.settings set whatsapp = '01000000009'`));
  assert.equal((await as(dab3, (q) => q<any>('select whatsapp from app.settings')))[0].whatsapp, '01000000009');
  assert.equal((await as(mona, (q) => q('select 1 from app.settings'))).length, 0);
  assert.equal((await as(mona, (q) => q(`update app.settings set whatsapp = '01000000001' returning id`))).length, 0);
  await denied(as(dab3, (q) => q('delete from app.settings')));
  const more = requestText({ name: 'عبايات', number: 770 }, '01012345678', 1500);
  for (const x of ['1,500 جنيه', 'عبايات', '770', '01012345678']) assert.ok(more.includes(x));
  const stop = requestText({ name: 'عبايات', number: null }, '01012345678');
  assert.ok(stop.includes('أوقف') && !stop.includes('التفعيلة'));
});

test('العميل يشوف الشغال وكل اللي فات من غير حد للمدة، والتوتال متحسبش مرتين', async () => {
  const phone = '01055555501';
  const old = await addAd(mona, 'قديم جدا', 700, 500, { phone, start: '2025-01-10' });
  await sys((q) => q(`update app.ads set spend = 480, completed_at = '2025-01-20' where id = $1`, [old.id]));
  const cur = await addAd(mona, 'أول نسخة', 1300, 1000, { phone });
  assert.equal(await as(mona, (q) => swapAd(q, cur.id, { spend: 400, name: 'تاني نسخة', caption: null, url: 'https://x.test/2', days: 3 })), null);
  await sys(autolink);
  await addAd(mona, 'عميل تاني', 900, 700, { phone: '01055555502' });
  const b = await sys((q) => clientBoard(q, phone));
  assert.deepEqual(b.ads.map((a) => [a.name, a.spend]), [['تاني نسخة', 400]]);
  assert.deepEqual(b.past.map((p) => [p.kind, p.name, p.spend]), [['swap', 'أول نسخة', 400], ['ad', 'قديم جدا', 480]]);
  assert.equal(b.total, 880);
  assert.ok(!/transferred|net|profit/.test(JSON.stringify(b)));
});

test('العميل يشوف ميزانية الحملة من الشيت، وبدأ وهينتهي إمتى', async () => {
  const phone = '01055555503', loose = '01055555504';
  const [a2] = await sys((q) => q<{ id: string }>(`insert into app.ad_accounts (name) values ('budget') returning id`));
  const up = (rows: string[]) => sys((q) => ingest(q, parseCsv('Campaign name,Campaign delivery,Amount spent (EGP),Ad set budget,Ad set budget type,Ends\n' + rows.join('\n')), a2.id, 'site', null));
  const reg = await addAd(mona, 'مطعم الميزانية', 1300, 1000, { phone, start: '2099-01-28', days: 5 });
  await sys((q) => q('update app.ads set ad_account_id = $2 where id = $1', [reg.id, a2.id]));
  const seen = async (p: string) => (await sys((q) => clientBoard(q, p))).ads.map((a) => [a.budget, a.budget_type, a.starts, a.ends]);
  assert.deepEqual(await seen(phone), [[null, null, '2099-01-28', '2099-02-02']]);
  await up([`مطعم ${phone},active,10,187.5,Daily,2099-02-09`, `حر ${loose},active,10,Using ad set budget,0,Ongoing`]);
  assert.deepEqual(await seen(phone), [[187.5, 'daily', '2099-01-28', '2099-02-02']]);
  assert.deepEqual(await seen(loose), [[null, null, null, null]]);
  // الميزانية اتغيرت، والحملة التانية بقى ليها ميزانية ونهاية
  await up([`مطعم ${phone},active,20,300,Daily,2099-02-09`, `حر ${loose},active,20,900,Lifetime,2099-03-01`]);
  assert.deepEqual(await seen(phone), [[300, 'daily', '2099-01-28', '2099-02-02']]);
  assert.deepEqual(await seen(loose), [[900, 'lifetime', null, '2099-03-01']]);
  // حملتين لنفس الإعلان: كل واحدة بميزانيتها
  await up([`مطعم ${phone},active,20,300,Daily,`, `مطعم تاني ${phone},active,20,100,Daily,`, `حر ${loose},active,20,900,Lifetime,2099-03-01`]);
  assert.deepEqual((await seen(phone)).map((a) => a[0]).sort(), [100, 300]);
  await up([`مطعم ${phone},active,20,300,Daily,`, `مطعم تاني ${phone},active,20,Using ad set budget,0,`, `حر ${loose},active,20,900,Lifetime,2099-03-01`]);
  assert.deepEqual((await seen(phone)).map((a) => a[0]).sort(), [300, null]);
  await sys((q) => q(`update app.ads set start_date = '2025-03-01', stopped_on = '2025-03-04' where id = $1`, [reg.id]));
  assert.deepEqual((await sys((q) => clientBoard(q, phone))).past.map((p) => [p.day, p.ends]), [['2025-03-01', '2025-03-04'], ['2025-03-01', '2025-03-04']]);
});

test('المبلغ الكلي: ميزانية اليوم في الأيام، والتبديل محسوب، ومبيظهرش لو الصرف عدّاه', async () => {
  const phone = '01055555505', loose = '01055555506';
  const [a2] = await sys((q) => q<{ id: string }>(`insert into app.ad_accounts (name) values ('planned') returning id`));
  const up = (rows: string[]) => sys((q) => ingest(q, parseCsv('Campaign name,Campaign delivery,Amount spent (EGP),Ad set budget,Ad set budget type,Starts,Ends\n' + rows.join('\n')), a2.id, 'site', null));
  const seen = async (p: string) => (await sys((q) => clientBoard(q, p))).ads.map((a) => [a.planned == null ? null : Math.round(a.planned), a.pct]);
  const reg = await addAd(mona, 'سبع أيام', 2900, 2000, { phone, days: 7 });
  await sys((q) => q('update app.ads set ad_account_id = $2 where id = $1', [reg.id, a2.id]));
  assert.deepEqual(await seen(phone), [[null, null]]);
  await up([`سبع أيام ${phone},active,1125,321.43,Daily,,`, `حر ${loose},active,100,200,Daily,2099-01-01,2099-01-06`]);
  assert.deepEqual(await seen(phone), [[2250, 50]]);
  assert.deepEqual(await seen(loose), [[1000, 10]]);
  await up([`سبع أيام ${phone},active,1125,1500,Lifetime,,`, `حر ${loose},active,100,200,Daily,,2099-01-06`]);
  assert.deepEqual(await seen(phone), [[1500, 75]]);
  assert.deepEqual(await seen(loose), [[null, null]]);
  // عدّى المبلغ بكتير: يرجع للحسبة القديمة من غير مبلغ كلي
  await up([`سبع أيام ${phone},active,1800,100,Daily,,`, `حر ${loose},active,100,200,Daily,,`]);
  assert.deepEqual(await seen(phone), [[null, 90]]);
  // اتبدّل: القديم صرف 1800، والجديد 100 في اليوم لمدة 4 أيام
  assert.equal(await as(mona, (q) => swapAd(q, reg.id, { spend: 1800, name: 'النسخة الجديدة', caption: null, url: 'https://x.test/3', days: 4 })), null);
  await sys((q) => claimOld(q, reg.id));
  await up([`سبع أيام ${phone},inactive,1800,100,Daily,,`, `النسخة الجديدة ${phone},active,20,100,Daily,,`, `حر ${loose},active,100,200,Daily,,`]);
  assert.deepEqual(await seen(phone), [[2200, 83]]);
});

const account = async (n: string) => (await sys((q) => q<{ id: string }>('insert into app.ad_accounts (name) values ($1) returning id', [n])))[0].id;
const adOn = async (a: string, name: string, phone: string, extra: Record<string, any> = {}) => { const r = await addAd(mona, name, 1300, 1000, { phone, ...extra });
  await sys((q) => q('update app.ads set ad_account_id = $2 where id = $1', [r.id, a])); return r; };
const push = (a: string, rows: string[]) => sys((q) => ingest(q, parseCsv('Campaign name,Campaign delivery,Amount spent (EGP),Results\n' + rows.join('\n')), a, 'site', null));
const board = (p: string) => sys((q) => clientBoard(q, p));

test('أربع حملات برقم واحد: العميل يشوفهم أربعة، والصرف كله على نفس التحويل', async () => {
  const a = await account('four'), p = '01055555601', c = (n: number, s = 'active', m = 1) => `بوست ${'أبجد'[n]} ${p},${s},${(n + 1) * 100 * m},${n + 1}`;
  const reg = await adOn(a, 'عميل الأربعة', p);
  await push(a, [0, 1, 2, 3].map((n) => c(n)));
  let b = await board(p);
  assert.deepEqual(b.ads.map((x) => [x.name, x.spend, x.results]), [['بوست د', 400, 4], ['بوست ج', 300, 3], ['بوست ب', 200, 2], ['بوست أ', 100, 1]]);
  assert.equal(b.total, 1000);
  assert.equal((await ad(reg.id)).spend, 1000);
  await push(a, [c(0, 'active', 2), c(1, 'inactive'), c(2, 'inactive'), c(3, 'active', 2)]);
  b = await board(p);
  assert.deepEqual([b.ads.map((x) => x.name), b.past.map((x) => x.name).sort(), b.total], [['بوست د', 'بوست أ'], ['بوست ب', 'بوست ج'], 1500]);
  await sys((q) => q('update app.ads set completed_at = now() where id = $1', [reg.id]));
  b = await board(p);
  assert.deepEqual([b.ads.length, b.past.length, b.total], [0, 4, 1500]);
});

test('حملة جديدة لعميل قديم: متتحسبش على إعلانه اللي خلص، وتظهر شغالة', async () => {
  const a = await account('renew'), p = '01055555602';
  const old = await adOn(a, 'القديم', p);
  await push(a, [`قديم ${p},active,500,50`]);
  await sys((q) => q('update app.ads set completed_at = now() where id = $1', [old.id]));
  await push(a, [`جديد ${p},active,70,7`, `قديم ${p},inactive,500,50`]);
  assert.equal((await ad(old.id)).spend, 500);
  let b = await board(p);
  assert.deepEqual([b.ads.map((x) => [x.name, x.spend]), b.past.map((x) => [x.name, x.spend]), b.total], [[['جديد', 70]], [['القديم', 500]], 570]);
  // الموظف سجل الجديد: ياخد حملته هو بس
  const fresh = await adOn(a, 'الجديد', p);
  await push(a, [`جديد ${p},active,90,9`, `قديم ${p},inactive,500,50`]);
  assert.deepEqual([(await ad(fresh.id)).spend, (await ad(old.id)).spend], [90, 500]);
});

test('إعلان أيامه خلصت ولسه متقفلش: حملة ظهرت بعده مبتتحسبش عليه، وحملته لو لسه شغالة تبان شغالة', async () => {
  const a = await account('late'), p = '01055555603';
  const old = await adOn(a, 'أيامه خلصت', p);
  await push(a, [`أصلي ${p},active,500,5`]);
  await sys((q) => q(`update app.ads set start_date = app.today() - 10 where id = $1`, [old.id]));
  await push(a, [`أصلي ${p},active,510,5`, `بعده ${p},active,40,4`]);
  assert.equal((await ad(old.id)).spend, 510);
  let b = await board(p);
  assert.deepEqual(b.ads.map((x) => [x.name, x.spend, x.remaining]), [['أيامه خلصت', 510, null], ['بعده', 40, null]]);
  await push(a, [`بعده ${p},active,60,4`]);
  b = await board(p);
  assert.deepEqual([b.ads.map((x) => x.name), b.past.map((x) => x.name), b.total], [['بعده'], ['أيامه خلصت'], 570]);
});

test('حملات قديمة واقفة بنفس الرقم متتحسبش على إعلان جديد', async () => {
  const a = await account('stale'), p = '01055555604';
  await push(a, [`زمان ${p},inactive,800,8`, `دلوقتي ${p},active,30,3`]);
  const reg = await adOn(a, 'المتسجل', p);
  await sys(autolink);
  assert.equal((await ad(reg.id)).spend, 30);
});

test('أربع إعلانات اتسجلوا واحد ورا التاني: كل حملة ترجع لإعلانها بالاسم، ومفيش كروت فاضية', async () => {
  const a = await account('one-by-one'), p = '01055555605', rows = ['أ', 'ب', 'ج'].map((n, i) => `منتج ${n} ${p},active,${(i + 1) * 100},1`);
  const x = await adOn(a, 'منتج أ', p);
  await push(a, rows);
  assert.equal((await ad(x.id)).spend, 600);
  const y = await adOn(a, 'منتج ب', p);
  await sys((q) => claimNew(q, y.id)); await sys(autolink);
  const z = await adOn(a, 'اسم مختلف', p);
  await sys((q) => claimNew(q, z.id)); await sys(autolink);
  assert.deepEqual([(await ad(x.id)).spend, (await ad(y.id)).spend, (await ad(z.id)).spend], [400, 200, null]);
  const b = await board(p);
  assert.deepEqual([b.ads.map((c) => c.spend).sort(), b.total], [[100, 200, 300], 600]);
});

test('شيت البرايفت: صاحبه بس، ومبيلمسش الشركة، وشيت الشركة مبيدخلش فيه', async () => {
  const H = 'Campaign name,Campaign delivery,Amount spent (EGP),Results\n', up = (who: string, rows: string[]) => as(who, (q) => ingestPrivate(q, parseCsv(H + rows.join('\n')), 'a'));
  const count = async () => (await sys((q) => q<{ n: number }>('select count(*)::int as n from app.campaigns')))[0].n, before = await count();
  await up(dab3, ['سر ضبع 01055555601,active,100,1', 'تاني,active,50,1']);
  await up(khaled, ['سر خالد,active,70,1']);
  assert.deepEqual((await as(dab3, privateCampaigns)).map((c) => c.spend), [100, 50]);
  assert.deepEqual((await as(khaled, privateCampaigns)).map((c) => c.name), ['سر خالد']);
  assert.equal((await as(mona, privateCampaigns)).length, 0);
  await denied(as(mona, (q) => ingestPrivate(q, parseCsv(H + 'x,active,1,1'), 'a')));
  await denied(as(khaled, (q) => q(`insert into app.private_campaigns (owner_id, key, name, running, spend) values ($1,'k','k',true,1)`, [dab3])));
  assert.equal(await count(), before);
  assert.ok(!JSON.stringify(await board('01055555601')).includes('سر'));
  await up(dab3, ['سر ضبع 01055555601,active,120,1']);
  assert.deepEqual((await as(dab3, privateCampaigns)).map((c) => [c.spend, c.running]), [[120, true], [50, false]]);
  await assert.rejects(up(dab3, ['سر ضبع 01055555601,active,10,1']), /أقل/);
  await assert.rejects(up(dab3, ['منتج أ 01055555605,active,100,1']), /شيت الشركة/);
  await as(khaled, (q) => q('delete from app.private_campaigns'));
  assert.equal((await as(dab3, privateCampaigns)).length, 2);
});

test('الموظف يشوف حملات إعلانه كل واحدة لوحدها، ومش حملات غيره', async () => {
  const a = await account('split'), p = '01055555606', r = await adOn(a, 'تلات حملات', p);
  await push(a, [`واحد ${p},active,100,1`, `اتنين ${p},active,300,3`, `تلاتة ${p},active,200,2`]);
  await push(a, [`واحد ${p},active,150,1`, `اتنين ${p},inactive,300,3`, `تلاتة ${p},active,200,2`]);
  await sys((q) => q('update app.members set sees_all = false where id = $1', [mido]));
  const see = (who: string) => as(who, async (q) => (await adCampaigns(q, r.id)).map((c) => [c.spend, c.running]));
  assert.deepEqual(await see(mona), [[200, true], [150, true], [300, false]]);
  assert.equal((await see(khaled)).length, 3);
  assert.equal((await see(mido)).length, 0);
  assert.equal((await as(mona, (q) => q('select 1 from app.campaigns'))).length, 0);
  await sys((q) => q('update app.members set sees_all = true where id = $1', [mido]));
  assert.equal((await see(mido)).length, 3);
  await sys((q) => q('update app.members set sees_all = false, active = false where id = $1', [mido]));
  assert.equal((await see(mido)).length, 0);
  await sys((q) => q('update app.members set active = true where id = $1', [mido]));
  await sys((q) => q('update app.ads set deleted_at = now() where id = $1', [r.id]));
  assert.equal((await see(mona)).length, 0);
});

test('حساب إعلاناتنا: كله إعلاناتنا لوحده، والقديم مبيتخصمش، والصرف بيتقسم على الشهور', async () => {
  const H = 'Campaign name,Campaign delivery,Amount spent (EGP),Results,Reporting ends\n';
  assert.equal(await sys((q) => addOursAccount(q, 'حساب الشركة')), null);
  const [acc2] = (await as(dab3, oursAccounts)).filter((a) => a.name === 'حساب الشركة');
  const up = (until: string, rows: string[]) => sys((q) => ingest(q, parseCsv(H + rows.map((r) => `${r},${until}`).join('\n')), acc2.id, 'site', null));
  const rows = () => sys(async (q) => (await q<any>(`select o.name, to_char(o.date,'YYYY-MM') as m, o.spend::float8 as spend from app.our_ads o join app.campaigns c on c.id = o.campaign_id
    where c.ad_account_id = $1 order by m, o.name`, [acc2.id])).map((r) => [r.name, r.m, r.spend]));
  const month = async (m: string) => (await as(dab3, (q) => summary(q, m))).ours;
  const before = await month('2026-01');
  // أول شيت: 20,000 قديم، ميتخصمش
  await up('2026-01-10', ['حملة الشركة 01055555601,active,20000,10']);
  assert.deepEqual(await rows(), []);
  assert.equal(await month('2026-01'), before);
  await up('2026-01-20', ['حملة الشركة 01055555601,active,20500,12', 'جديدة,active,300,3']);
  await up('2026-01-20', ['حملة الشركة 01055555601,active,20500,12', 'جديدة,active,300,3']); // نفس الشيت مرتين
  assert.deepEqual(await rows(), [['جديدة', '2026-01', 300], ['حملة الشركة 01055555601', '2026-01', 500]]);
  await up('2026-02-05', ['حملة الشركة 01055555601,active,20900,12', 'جديدة,inactive,300,3']);
  assert.deepEqual(await rows(), [['جديدة', '2026-01', 300], ['حملة الشركة 01055555601', '2026-01', 500], ['حملة الشركة 01055555601', '2026-02', 400]]);
  assert.deepEqual([await month('2026-01') - before, await month('2026-02')], [800, 400]);
  const c = await as(khaled, oursCampaigns);
  assert.deepEqual(c.map((x) => [x.spend, x.old_spend, x.running]), [[20900, 20000, true], [300, 0, false]]);
  // العميل والموظف ونتايج الصرف ميشوفوهاش، ولا الموظف يرفع عليها
  assert.ok(!JSON.stringify(await board('01055555601')).includes('حملة الشركة'));
  assert.equal((await as(mona, oursCampaigns)).length, 0);
  assert.ok(!(await as(mona, sheetAccounts)).some((a) => a.id === acc2.id));
  const b = await as(dab3, spendBoard);
  assert.ok(!b.loose.some((l) => l.name.startsWith('حملة الشركة')) && !b.uploads.some((u) => u.id === acc2.id));
});

test('حساب إعلاناتنا: مبيتلخبطش مع حسابات العملاء', async () => {
  const H = 'Campaign name,Campaign delivery,Amount spent (EGP)\n', csv = (r: string[]) => parseCsv(H + r.join('\n'));
  const empty = await account('فاضي'), client = await account('عملاء بجد');
  await sys((q) => ingest(q, csv(['محل عميل,active,10', 'محل عميل 2,active,10']), client, 'site', null));
  assert.equal(await sys((q) => addOursAccount(q, 'فاضي')), null);
  assert.match((await sys((q) => addOursAccount(q, 'عملاء بجد')))!, /عملاء/);
  assert.ok((await as(dab3, oursAccounts)).some((a) => a.id === empty));
  await assert.rejects(sys((q) => ingest(q, csv(['محل عميل,active,12', 'محل عميل 2,active,12']), empty, 'site', null)), /شيت العملاء/);
  await sys((q) => ingest(q, csv(['إعلان لينا,active,50']), empty, 'site', null));
  await assert.rejects(sys((q) => ingest(q, csv(['إعلان لينا,active,60']), client, 'site', null)), /إعلاناتنا/);
  await denied(as(mona, (q) => q('update app.ad_accounts set ours = true')));
});

test('لينكات البوست: الجديد مكان القديم، والقديم كله محفوظ ومحدش يعدّله', async () => {
  const { id } = await addAd(mona, 'لينكات', 1300, 1000);
  await sys((q) => q('update app.members set sees_all = false where id = $1', [mido]));
  const set = (who: string, url: string) => as(who, (q) => q('update app.ads set post_url = $2 where id = $1 returning id', [id, url]));
  const get = async (who = mona) => { const [a] = await as(who, (q) => listAds(q, { id })); return a && [a.post_url, a.link_by, a.links.map((l) => [l.url, l.by])]; };
  assert.deepEqual(await get(), [null, null, []]);
  await set(mona, 'https://x.test/1'); await set(mona, 'https://x.test/2'); await set(khaled, 'https://x.test/3');
  assert.deepEqual(await get(), ['https://x.test/3', 'khaled', [['https://x.test/2', 'mona'], ['https://x.test/1', 'mona']]]);
  await set(mona, 'https://x.test/3'); // نفسه: مفيش سطر جديد
  await set(mona, 'https://x.test/1'); // رجع للأول
  assert.deepEqual(await get(), ['https://x.test/1', 'mona', [['https://x.test/3', 'khaled'], ['https://x.test/2', 'mona']]]);
  assert.equal((await set(mido, 'https://x.test/9')).length, 0);
  assert.equal((await as(mido, (q) => q('select 1 from app.ad_links where ad_id = $1', [id]))).length, 0);
  await denied(as(mona, (q) => q('delete from app.ad_links')));
  await denied(as(mona, (q) => q(`insert into app.ad_links (ad_id, url) values ($1, 'https://x.test/z')`, [id])));
  assert.equal(await as(mona, (q) => swapAd(q, id, { spend: 100, name: 'لينكات 2', caption: null, url: 'https://x.test/4', days: 3 })), null);
  assert.equal((await as(mona, (q) => listAds(q, { id })))[0].links.length, 3);
});

const claude = (id = dab3): Ctx => ({ who: { id, role: 'admin', private_kind: 'net' }, me: (fn) => as(id, fn), sys });
const tool = async (name: string, args: any = {}) => { const t = await callTool(name, args, claude()); try { return JSON.parse(t); } catch { return t; } };

test('كلود: لينك ضبع بس اللي يشتغل', async () => {
  const add = (id: string, h: string) => sys((q) => q('insert into app.claude_tokens (token_hash, created_by) values ($1,$2)', [h, id]));
  await add(dab3, 'td'); await add(khaled, 'tk'); await add(mona, 'tm');
  const who = async (h: string) => (await sys((q) => claudeOwner(q, h)))?.id;
  assert.deepEqual([await who('td'), await who('tk'), await who('tm'), await who('x')], [dab3, undefined, undefined, undefined]);
  await denied(as(khaled, (q) => q(`update app.members set private_kind = 'net' where id = $1`, [khaled])));
  await sys((q) => q('update app.claude_tokens set revoked_at = now()'));
  assert.equal(await who('td'), undefined);
});

test('كلود: يشوف الشركة وبرايفت ضبع، وعمره ما يشوف برايفت خالد', async () => {
  await as(khaled, (q) => q(`insert into app.private_entries (name, transferred, spent) values ('سر_خالد_1', 7000, 100)`));
  await as(khaled, (q) => ingestPrivate(q, parseCsv('Campaign name,Campaign delivery,Amount spent (EGP)\nسر_خالد_2,active,10'), 'a'));
  const kc = await account('حساب خالد كلود');
  await sys((q) => ingest(q, parseCsv('Campaign name,Campaign delivery,Amount spent (EGP)\nسر_خالد_3 01077000111,active,10\nعادية كلود,active,5'), kc, 'site', null));
  const [c3] = await sys((q) => q<any>(`select id from app.campaigns where name like 'سر_خالد_3%'`));
  await as(khaled, (q) => q(`update app.campaigns set link='private', private_owner=$2 where id=$1`, [c3.id, khaled]));
  await as(dab3, (q) => q(`insert into app.private_entries (name, net) values ('برايفت_ضبع_كلود', 900)`));
  const x = await addAd(mona, 'إعلان كلود', 1300, 1000, { phone: '01077000222' });
  const args: any = { get_ad: { number: x.number }, list_entries: { kind: 'ours', month: 'all' } };
  for (const t of TOOLS.filter((t) => t.annotations.readOnlyHint))
    for (const extra of [{}, { month: 'all' }, { search: 'سر' }, { search: '01077000111' }])
      assert.ok(!(await callTool(t.name, { ...args[t.name], ...extra }, claude())).includes('سر_خالد'), t.name);
  await assert.rejects(tool('link_campaign', { campaign_id: c3.id, target: 'ours', confirmed: true }), /مش موجودة/);
  await assert.rejects(tool('fix_campaign_phone', { campaign_id: c3.id, phone: '01012345678', confirmed: true }), /مش موجودة/);
  const [ke] = await sys((q) => q<any>(`select id from app.private_entries where name = 'سر_خالد_1'`));
  await assert.rejects(tool('save_entry', { kind: 'private', id: ke.id, amount: 1, confirmed: true }), /مش موجود/);
  assert.ok((await tool('my_private')).ads.some((e: any) => e.name === 'برايفت_ضبع_كلود' && e.net === 900));
  const s = await tool('search_ads', { search: '01077000222' });
  assert.deepEqual([s.totals.ads, s.totals.profit, s.ads[0].added_by], [1, 300, 'mona']);
  assert.equal((await tool('search_ads', { search: '01077000222', over_net: true })).totals.ads, 0);
  assert.equal((await tool('search_ads', { search: '01077000222', ends_within_days: 5 })).totals.ads, 1);
  const m = await as(dab3, (q) => summary(q, null)), r = await tool('company_summary', { month: 'all' });
  assert.deepEqual([r.ads_profit, r.profit_after_expenses, r.left_after_savings], [m.profit, m.clear, m.left]);
  assert.equal((await tool('staff_report', { month: 'all' })).find((e: any) => e.name === 'mona').ads, (await as(mona, (q) => summary(q, null))).count);
});

test('كلود: مفيش تعديل غير بعد الموافقة، وكله متسجل، ومفيش مسح', async () => {
  const log = async (who = dab3) => (await as(who, (q) => q<any>('select what from app.claude_log'))).length;
  const count = async () => (await as(dab3, (q) => q('select 1 from app.ads'))).length;
  const last = async () => (await sys((q) => q<any>('select last_value::int as v from app.ad_number_seq')))[0].v;
  const a = { activation: 90001, name: 'من كلود 01077000333', client_phone: '٠١٠٧٧٠٠٠٣٣٣', client_type: 'new', line: 'main', transferred: 2000, net: 1500, days: 5, ad_account: 'a', post_url: 'facebook.com/x/1' };
  const [n0, s0, l0] = [await count(), await last(), await log()];
  assert.match(await tool('add_ad', a), /معاينة.*المكسب 500/s);
  assert.match(await tool('add_ad', { ...a, confirmed: 'true' }), /معاينة/); // لازم true بجد
  await assert.rejects(tool('add_ad', { ...a, net: 0 }), /الصافي/);
  await assert.rejects(tool('add_ad', { ...a, ad_account: 'zz' }), /مش متسجل/);
  assert.deepEqual([await count(), await last(), await log()], [n0, s0, l0]);
  assert.match(await tool('add_ad', { ...a, confirmed: true }), /^تم/);
  await assert.rejects(tool('add_ad', { ...a, confirmed: true }), /متسجل قبل كده/);
  const number = (await tool('search_ads', { search: '01077000333' })).ads[0].number;
  assert.match(await tool('update_ad', { number, transferred: 2500 }), /معاينة.*من 2000 لـ 2500/s);
  assert.equal((await tool('get_ad', { number })).transferred, 2000);
  await tool('update_ad', { number, transferred: 2500, confirmed: true });
  await tool('add_ad_link', { number, url: 'https://x.test/n', confirmed: true });
  const g = await tool('get_ad', { number });
  assert.deepEqual([g.transferred, g.net, g.days, g.profit, g.post_url, g.links.length], [2500, 1500, 5, 1000, 'https://x.test/n', 1]);
  assert.match(await tool('save_entry', { kind: 'obligations', name: 'إيجار كلود', amount: 100, category: 'rent' }), /معاينة/);
  await tool('save_entry', { kind: 'obligations', name: 'إيجار كلود', amount: 100, category: 'rent', confirmed: true });
  const e = (await tool('list_entries', { kind: 'obligations' })).entries.filter((x: any) => x.name === 'إيجار كلود');
  assert.deepEqual(e.map((x: any) => [x.amount, x.category]), [[100, 'rent']]);
  await tool('save_entry', { kind: 'obligations', id: e[0].id, amount: 150, confirmed: true });
  assert.deepEqual((await tool('list_entries', { kind: 'obligations' })).entries.filter((x: any) => x.id === e[0].id).map((x: any) => [x.name, x.amount, x.category]), [['إيجار كلود', 150, 'rent']]);
  const left = (await tool('my_private')).left_from_all_months;
  await tool('save_entry', { kind: 'private', private_type: 'transfer', amount: 50, confirmed: true });
  assert.equal((await tool('my_private')).left_from_all_months, left - 50);
  assert.deepEqual([await log(), await log(khaled), await log(mona)], [l0 + 6, 0, 0]);
  await denied(as(dab3, (q) => q('delete from app.claude_log')));
  assert.ok(!TOOLS.some((t) => /delete|remove|password|staff_/.test(t.name.replace('staff_report', ''))));
  await assert.rejects(tool('constructor'), /مش معروفة/);
});

test('كلود: يربط الحملات ويرفع الشيت', async () => {
  const id = await account('حساب رفع كلود');
  const csv = 'Campaign name,Campaign delivery,Amount spent (EGP)\nحملة مش مربوطة كلود,active,40';
  assert.match(await tool('upload_ads_report', { ad_account: 'حساب رفع كلود', csv }), /1 حملة/);
  const [c] = await tool('search_campaigns', { search: 'مش مربوطة كلود', unlinked: true });
  const ad1 = await addAd(mona, 'عميل ربط كلود', 1300, 1000, { phone: '01077000444' });
  assert.match(await tool('link_campaign', { campaign_id: c.campaign_id, target: String(ad1.number) }), /معاينة/);
  assert.equal((await ad(ad1.id)).spend, null);
  await tool('link_campaign', { campaign_id: c.campaign_id, target: String(ad1.number), confirmed: true });
  assert.equal((await ad(ad1.id)).spend, 40);
  assert.ok(id);
  assert.match(await tool('upload_private_report', { ad_account: 'حساب ضبع', csv: 'Campaign name,Campaign delivery,Amount spent (EGP)\nبرايفت كلود ضبع,active,77' }), /1 حملة/);
  assert.ok((await tool('my_private')).sheet_campaigns.some((x: any) => x.spend === 77));
  assert.ok(!(await as(khaled, privateCampaigns)).some((x) => x.spend === 77));
});

test('إعلان تبع ضبع: صافي بس، بره حسابات الشركة، وضبع واللي سجله بس يشوفوه', async () => {
  const staff = { id: mona, role: 'staff' as const, private_kind: 'net' as const };
  const form = (o: Record<string, string>) => { const f = new FormData(); for (const [k, v] of Object.entries({ activation: String(++typed), name: 'بتاع ضبع', client_phone: '01088000111', client_type: 'new', net: '800', days: '4',
    start_date: '2025-03-10', ad_account_id: acc, post_url: 'https://x.test/d', ...o })) f.set(k, v); return f; };
  const save = (o: Record<string, string>, me: any = staff) => as(me.id, (q) => writeAd(q, me, form(o)));
  const month = (who: string) => as(who, async (q) => [await summary(q, '2025-03'), await byAccount(q, '2025-03')]);
  await sys((q) => q('update app.members set sees_all = true where id = $1', [mido]));
  const [m0, k0, left0, c0] = [await month(dab3), await month(khaled), await as(dab3, privateLeft), await as(dab3, counts)];
  assert.match((await save({ for: 'main' })).error!, /محول/); // إعلان العميل لسه لازم محول
  assert.match((await save({ for: 'dab3', net: '' })).error!, /الصافي/);
  assert.match((await save({ for: 'dab3' }, { id: khaled, role: 'admin', private_kind: 'balance' })).error!, /صاحبه نفسه/);
  const id = (await save({ for: 'dab3', transferred: '5000' })).id!; // حتى لو المحول اتبعت، مبيتسجلش
  const seen = async (who: string) => (await as(who, (q) => listAds(q, { id }))).length;
  assert.deepEqual([await seen(dab3), await seen(mona), await seen(khaled), await seen(mido)], [1, 1, 0, 0]);
  const [a] = await as(dab3, (q) => listAds(q, { id }));
  assert.deepEqual([a.transferred, a.net, a.profit, a.owner_id, a.client_phone, a.created_by_name], [null, 800, null, dab3, '01088000111', 'mona']);
  assert.equal(a.number, null); // حتى لو رقم التفعيلة اتبعت، مبيتسجلش
  // حسابات الشركة زي ما هي عند الاتنين، والصافي نزل في برايفت ضبع
  assert.deepEqual([await month(dab3), await month(khaled)], [m0, k0]);
  assert.equal(await as(dab3, privateLeft), left0 + 800);
  assert.deepEqual((await as(dab3, (q) => privateEntries(q, '2025-03'))).map((e) => [e.name, e.net, e.auto, e.by]), [['بتاع ضبع', 800, true, 'mona']]);
  assert.equal((await as(khaled, (q) => privateEntries(q, '2025-03'))).length, 0);
  // شريكه ميقدرش يوصله ولا يعدّله ولا يحوّل إعلان شركة لضبع، والموظف التاني كمان
  await as(mona, (q) => q(`insert into app.files (kind, ad_id, path, mime) values ('activation',$1,'pd','image/webp')`, [id]));
  for (const who of [khaled, mido]) {
    assert.equal((await as(who, (q) => q('update app.ads set net = 1 where id = $1 returning id', [id]))).length, 0);
    assert.equal((await as(who, (q) => q('select 1 from app.files where ad_id = $1', [id]))).length, 0);
    assert.equal((await as(who, (q) => q('select 1 from app.ad_links where ad_id = $1', [id]))).length, 0);
  }
  const co = await addAd(mona, 'شركة لضبع', 1300, 1000, { start: '2025-04-01' });
  await denied(as(khaled, (q) => q('update app.ads set transferred = null, owner_id = $2 where id = $1', [co.id, dab3])));
  await denied(as(mona, (q) => q(`insert into app.ads (name, client_type, net, days, owner_id) values ('x','new',1,1,$1)`, [mido])));
  // حملته بتتربط برقم العميل، والعميل يشوفه، والشريك ميشوفش الحملة
  await sys((q) => q('update app.ads set start_date = app.today() where id = $1', [id]));
  await sys((q) => ingest(q, parseCsv('Campaign name,Campaign delivery,Amount spent (EGP)\nحملة_ضبع 01088000111,active,790'), acc, 'site', null));
  assert.equal((await ad(id)).spend, 790);
  assert.equal((await as(khaled, (q) => q(`select 1 from app.campaigns where name like 'حملة_ضبع%'`))).length, 0);
  assert.equal((await as(khaled, (q) => adCampaigns(q, id))).length, 0);
  assert.equal((await as(mido, (q) => adCampaigns(q, id))).length, 0);
  assert.equal((await as(mona, (q) => adCampaigns(q, id))).length, 1);
  assert.ok(JSON.stringify(await board('01088000111')).includes('790'));
  assert.ok(!JSON.stringify(await as(khaled, spendBoard)).includes('بتاع ضبع'));
  // مش بيطلع "محولش"، بس بيطلع لضبع إنه قرب يخلص
  const b = await as(dab3, spendBoard);
  assert.ok(!b.unpaid.some((x) => x.id === id) && b.near.some((x) => x.id === id && !x.unpaid));
  assert.equal((await as(dab3, counts)).unpaid, c0.unpaid);
  // كلود
  const s = await tool('search_ads', { search: '01088000111' });
  assert.deepEqual([s.totals.ads, s.dab3_totals.net, s.ads[0].for_dab3], [0, 800, true]);
  assert.ok((await tool('my_private', { month: 'all' })).ads.some((x: any) => x.ad_id === id && x.ad_number === null && x.net === 800));
  assert.match(await tool('add_ad', { name: 'ضبع كلود', client_phone: '01088000222', client_type: 'old', net: 300, days: 2, ad_account: 'a', post_url: 'https://x.test/k', for_dab3: true }), /معاينة.*تبع ضبع.*الصافي 300/s);
  await tool('update_ad', { ad_id: s.ads[0].ad_id, net: 900, confirmed: true });
  await assert.rejects(tool('update_ad', { ad_id: id, activation: 90003, confirmed: true }), /ملوش رقم/);
  await assert.rejects(tool('update_ad', { ad_id: id, for_dab3: false, line: 'main', transferred: 1200, confirmed: true }), /اكتب رقم التفعيلة/);
  assert.equal((await tool('get_ad', { ad_id: id })).net, 900);
  await assert.rejects(tool('get_ad', {}), /مفيش تفعيلة/);
  assert.deepEqual((({ net, transferred, owner_id }) => [net, transferred, owner_id])((await as(dab3, (q) => listAds(q, { id })))[0]), [900, null, dab3]);
  // اتسجل غلط: الموظف يرجّعه إعلان عميل
  assert.match((await save({ id, for: 'menna', transferred: '1200', activation: '' })).error!, /اكتب رقم التفعيلة/);
  await save({ id, for: 'menna', transferred: '1200', activation: '70001' });
  assert.equal((await ad(id)).number, 70001);
  assert.equal(await seen(khaled), 1);
  assert.equal(await as(dab3, privateLeft), left0);
  // العميل: على الرقم الأساسي ولا رقم منة. الاتنين في حسابات الشركة، والقديم من غير تحديد يفضل زي ما هو
  const whose = async (x: string) => (await as(mona, (q) => listAds(q, { id: x })))[0].for;
  assert.equal(await whose(id), 'menna');
  assert.match((await save({})).error!, /لمين/);
  assert.match((await save({ transferred: '1000', for: 'xx' })).error!, /لمين/);
  const profit = async () => (await as(khaled, (q) => summary(q, '2025-03'))).profit, p0 = await profit();
  const c1 = (await save({ for: 'main', transferred: '1000' })).id!;
  assert.deepEqual([await whose(c1), await profit() - p0], ['main', 200]);
  await save({ id: c1, transferred: '1100' });
  assert.equal(await whose(c1), 'main');
  await save({ id: c1, for: 'khaled' });
  assert.equal(await whose(c1), 'khaled');
  assert.equal((await ad(c1)).number, null); // بقى برايفت: رقمه اتشال
  assert.equal(await profit(), p0);
  assert.equal(await whose(co.id), 'client');
  await save({ id: co.id, transferred: '1300' });
  assert.equal(await whose(co.id), 'client');
  await sys((q) => q('update app.members set sees_all = false where id = $1', [mido]));
});

test('إعلان تبع خالد: زي ضبع بالظبط، وضبع ميشوفوش، ولا كلود', async () => {
  const staff = { id: mona, role: 'staff' as const, private_kind: 'net' as const };
  const f = (who: string) => { const x = new FormData(); for (const [k, v] of Object.entries({ activation: String(++typed), for: who, name: 'بتاع_خالد', client_phone: '01088000999', client_type: 'old', net: '600', days: '3', start_date: '2025-06-01',
    ad_account_id: acc, post_url: 'https://x.test/kh', note: 'ملاحظة_خالد' })) x.set(k, v); return x; };
  const [s0, l0] = [await as(dab3, (q) => summary(q, '2025-06')), await as(dab3, privateLeft)];
  const { id } = await as(mona, (q) => writeAd(q, staff, f('khaled')));
  const get = async (who: string) => (await as(who, (q) => listAds(q, { id: id! })))[0];
  assert.deepEqual([(await get(khaled)).owner_id, (await get(khaled)).for, (await get(mona)).for, await get(dab3)], [khaled, 'khaled', 'khaled', undefined]);
  assert.deepEqual((await as(khaled, (q) => privateEntries(q, '2025-06'))).map((e) => [e.name, e.net, e.transferred]), [['بتاع_خالد', 600, null]]);
  assert.deepEqual([await as(dab3, (q) => summary(q, '2025-06')), await as(dab3, privateLeft)], [s0, l0]);
  assert.equal((await as(dab3, (q) => q('update app.ads set net = 1 where id = $1 returning id', [id]))).length, 0);
  // خالد ميسجلش لضبع
  assert.match((await as(khaled, (q) => writeAd(q, { id: khaled, role: 'admin', private_kind: 'balance' }, f('dab3')))).error!, /صاحبه نفسه/);
  for (const [n, a] of [['search_ads', { search: '01088000999' }], ['pending_notes', {}], ['my_private', { month: 'all' }]] as const)
    assert.ok(!(await callTool(n, a, claude())).includes('_خالد'), n);
  // ملاحظته توصل خالد بس
  const has = async (who: string) => (await as(who, pendingNotes)).some((n) => n.body === 'ملاحظة_خالد');
  assert.deepEqual([await has(khaled), await has(dab3)], [true, false]);
});

test('الملاحظات: تفضل عند كل شريك لحد ما يراجعها بنفسه', async () => {
  const { id, number } = await addAd(mona, 'عليه ملاحظة', 1300, 1000);
  const note = (who: string, t: string) => as(who, (q) => writeNote(q, id, t));
  const mine = async (who: string) => (await as(who, pendingNotes)).filter((n) => n.ad_id === id).map((n) => [n.body, n.reviewed_by]);
  const review = (who: string, n: string) => as(who, (q) => q('insert into app.note_reviews (note_id) values ($1)', [n]));
  assert.match((await note(mona, '  ')).error!, /اكتب/);
  const n = (await note(mona, 'العميل باقي له 500')).id!;
  assert.deepEqual([await mine(dab3), await mine(khaled)], [[['العميل باقي له 500', []]], [['العميل باقي له 500', []]]]);
  await review(dab3, n);
  assert.deepEqual([await mine(dab3), await mine(khaled)], [[], [['العميل باقي له 500', ['dab3']]]]);
  await denied(review(mona, n)); // الموظف ميراجعش مكانهم
  await denied(as(dab3, (q) => q('insert into app.note_reviews (note_id, member_id) values ($1,$2)', [n, khaled])));
  // بعد المراجعة متتمسحش، وقبلها اللي كتبها بس يمسحها
  const del = (who: string, x: string) => as(who, async (q) => (await q('delete from app.ad_notes where id = $1 returning id', [x])).length);
  assert.equal(await del(mona, n), 0);
  const n2 = (await note(mona, 'غلط')).id!;
  assert.deepEqual([await del(mido, n2), await del(khaled, n2), await del(mona, n2)], [0, 0, 1]);
  await review(khaled, n);
  assert.deepEqual([await mine(khaled), (await as(mona, (q) => listAds(q, { id })))[0].notes.map((x) => x.reviews.map((r) => r.name))], [[], [['dab3', 'khaled']]]);
  await assert.rejects(as(mido, (q) => q(`insert into app.ad_notes (ad_id, body) values ($1,'x')`, [id])), /row-level/);
  // ملاحظة من شريك توصل التاني بس
  await note(khaled, 'من خالد');
  assert.deepEqual([(await mine(dab3)).length, (await mine(khaled)).length], [1, 0]);
  assert.match(await tool('add_note', { number, note: 'من كلود' }), /معاينة/);
  assert.equal((await as(mona, (q) => listAds(q, { id })))[0].notes.length, 2);
});

test('الموظفين يعدّلوا في إعلانات بعض، من غير البرايفت ومن غير مسح', async () => {
  const w = (id: string) => ({ id, role: 'staff' as const, private_kind: 'net' as const });
  const f = (o: Record<string, string>) => { const x = new FormData(); for (const [k, v] of Object.entries({ activation: String(++typed), for: 'main', name: 'زميل', client_phone: '01099000111', client_type: 'new', transferred: '1500', net: '1000', days: '5',
    start_date: cairoToday(), ad_account_id: acc, post_url: 'https://x.test/z', ...o })) x.set(k, v); return x; };
  const all = (v: boolean) => sys((q) => q('update app.members set sees_all = $2, active = true where id = $1', [mido, v]));
  const id = (await as(mona, (q) => writeAd(q, w(mona), f({})))).id!;
  const row = async () => (await as(mona, (q) => listAds(q, { id })))[0];
  await all(false);
  assert.match((await as(mido, (q) => writeAd(q, w(mido), f({ id, net: '900' })))).error!, /مش مسموحلك/);
  await all(true);
  // كل حاجة على إعلان زميله: بيانات، لينك، اسكرين، ملاحظة، تبديل ورجوعه
  assert.equal((await as(mido, (q) => writeAd(q, w(mido), f({ id, net: '900' })))).id, id);
  await as(mido, (q) => q(`update app.ads set post_url = 'https://x.test/z2' where id = $1`, [id]));
  await as(mido, (q) => q(`insert into app.files (kind, ad_id, path, mime) values ('activation',$1,'pz','image/webp')`, [id]));
  assert.ok((await as(mido, (q) => writeNote(q, id, 'من ميدو'))).id);
  assert.equal(await as(mido, (q) => swapAd(q, id, { spend: 10, name: 'زميل جديد', caption: null, url: 'https://x.test/z3', days: 2 })), null);
  assert.equal(await as(mido, async (q) => undoSwap(q, (await listAds(q, { id }))[0].swaps[0].id)), true);
  const a = await row();
  assert.deepEqual([a.net, a.created_by_name, a.link_by, a.notes[0].by, a.shots.length], [900, 'mona', 'mido', 'mido', 1]);
  // ميحوّلوش لبرايفت، وميمسحوش، وميلمسوش برايفت سجله زميله
  assert.match((await as(mido, (q) => writeAd(q, w(mido), f({ id, for: 'dab3' })))).error!, /اللي سجل/);
  await denied(as(mido, (q) => q('update app.ads set deleted_at = now() where id = $1', [id])));
  const p = (await as(mona, (q) => writeAd(q, w(mona), f({ for: 'khaled' })))).id!;
  assert.equal((await as(mido, (q) => q('update app.ads set net = 1 where id = $1 returning id', [p]))).length, 0);
  await denied(as(mido, (q) => q(`insert into app.files (kind, ad_id, path, mime) values ('activation',$1,'pq','image/webp')`, [p])));
  await all(false);
});

test('المكسب يوم بيوم: مجموع الأيام هو صافي الشهر، وكل يوم بإعلاناته', async () => {
  await as(dab3, async (q) => {
    await q(`insert into app.obligations (name, category, amount, date) values ('إيجار','rent',150,'2024-05-02')`);
    await q(`insert into app.our_ads (name, spend, date) values ('لينا',40,'2024-05-03')`);
  });
  for (const [d, t, n] of [['2024-05-01', 1000, 800], ['2024-05-01', 500, 450], ['2024-05-02', 300, 200], ['2024-05-02', null, 100]])
    await as(mona, (q) => q(`insert into app.ads (name, client_type, transferred, net, days, start_date, ad_account_id) values ('يومي','new',$1,$2,3,$3,$4)`, [t, n, d, acc]));
  const { d, s, a } = await as(dab3, async (q) => ({ d: await daily(q, '2024-05'), s: await summary(q, '2024-05'), a: await dayAds(q, '2024-05') }));
  assert.deepEqual(d.map((x) => [x.day, x.count, x.profit, x.costs, x.clear]), [[1, 2, 250, 0, 250], [2, 2, 100, 150, -50], [3, 0, 0, 40, -40]]);
  assert.equal(d.reduce((t, x) => t + x.clear, 0), s.clear);
  assert.deepEqual([a.length, a.filter((x) => x.date === '2024-05-02').map((x) => x.profit).sort()], [4, [100, null]]);
  // الموظف ميشوفش المصاريف
  assert.ok((await as(mona, (q) => daily(q, '2024-05'))).every((x) => x.costs === 0));
});

test('رقم اتسجل على حملة شغالة: تظهر مع الإعلانات بسعر الرسالة، وتتربط لما بياناتها تكمل', async () => {
  const a = await newAcc('open'), p = '01077700011';
  await send(a, line('شغالة من غير رقم', 100) + line('تانية من غير رقم', 60) + line('ثابتة', 1));
  const [c, c2] = await sys((q) => q<any>(`select id, name from app.campaigns where ad_account_id = $1 and name like '%من غير رقم' order by name desc`, [a]));
  await sys((q) => q(`update app.campaigns set results = 40, result_type = 'messages' where id = any($1::uuid[])`, [[c.id, c2.id]]));
  const mineOpen = (w: string) => as(w, async (q) => (await openCampaigns(q)).filter((x) => x.ad_account_id === a));
  assert.equal((await mineOpen(mona)).length, 0);
  for (const x of [c, c2]) await as(mona, (q) => q('select app.fix_campaign_phone($1, $2)', [x.id, p]));
  await sys(autolink);
  assert.deepEqual((await mineOpen(mona)).map((x) => [x.phone, x.results]), [[p, 40], [p, 40]]);
  const board = async () => (await sys((q) => clientBoard(q, p))).ads.map((x) => [x.spend, x.results, x.cost]);
  assert.deepEqual(await board(), [[c.name, 100], [c2.name, 60]].map(([, s]) => [s, 40, Number(s) / 40]));
  // برايفت شريك متظهرش لحد
  await as(khaled, (q) => q(`update app.campaigns set link='private', private_owner=app.me() where id=$1`, [c2.id]));
  assert.equal((await mineOpen(mona)).length, 1);
  assert.equal((await mineOpen(dab3)).length, 1);
  // الموظف يكمّل البيانات، فتتربط بالإعلان ده بالذات
  const f = new FormData(); for (const [k, v] of Object.entries({ activation: String(++typed), for: 'main', name: 'كمّلته', client_phone: p, client_type: 'new', transferred: '300', net: '200', days: '5', start_date: cairoToday(), ad_account_id: a, post_url: 'https://x.test/o', campaign: c.id })) f.set(k, v);
  const id = (await as(mona, (q) => writeAd(q, { id: mona, role: 'staff', private_kind: 'net' }, f))).id!;
  await sys(autolink);
  const [ad] = await as(mona, (q) => listAds(q, { id }));
  assert.deepEqual([ad.spend, ad.results], [100, [{ type: 'messages', results: 40, cost: 2.5 }]]);
  assert.equal((await mineOpen(mona)).length, 0);
  // ميسرقش حملة مربوطة، ولا يربط على إعلان مش بتاعه
  assert.equal((await as(mona, (q) => q<any>('select app.take_campaign($1, $2) as ok', [c.id, id])))[0].ok, false);
  await sys((q) => q(`update app.campaigns set link = null, private_owner = null where id = $1`, [c2.id]));
  await sys((q) => q('update app.members set active = true where id = $1', [mido]));
  assert.equal((await as(mido, (q) => q<any>('select app.take_campaign($1, $2) as ok', [c2.id, id])))[0].ok, false);
  await sys((q) => q('update app.members set active = false where id = $1', [mido]));
  assert.equal((await as(mido, (q) => openCampaigns(q))).length, 0);
});

test('رقم التفعيلة: الموظف بيكتبه، ومبيتكررش، والبرايفت من غير رقم، والممسوح يرجع متاح', async () => {
  const w = { id: mona, role: 'staff' as const, private_kind: 'net' as const };
  const f = (o: Record<string, string>) => { const x = new FormData(); for (const [k, v] of Object.entries({ for: 'main', name: 'برقمه', client_phone: '01099000777', client_type: 'new', transferred: '900', net: '700', days: '5',
    start_date: cairoToday(), ad_account_id: acc, post_url: 'https://x.test/n', ...o })) x.set(k, v); return x; };
  const save = (o: Record<string, string>) => as(mona, (q) => writeAd(q, w, f(o)));
  const num = async (id: string) => (await sys((q) => q<any>('select number from app.ads where id = $1', [id])))[0].number;
  assert.match((await save({})).error!, /اكتب رقم التفعيلة/);
  for (const bad of ['abc', '0', '-5', '1.5', '1000000']) assert.match((await save({ activation: bad })).error!, /أرقام بس/, bad);
  const id = (await save({ activation: '#٦٠٠٠١' })).id!;
  assert.equal(await num(id), 60001);
  assert.match((await save({ activation: '60001' })).error!, /متسجل لإعلان تاني/);
  // تعديل بنفس رقمه، ومن غير رقم، وبرقم جديد
  assert.equal((await save({ id, activation: '60001' })).id, id);
  assert.equal((await save({ id })).id, id);
  assert.equal(await num(id), 60001);
  assert.match((await save({ id, activation: '' })).error!, /اكتب رقم التفعيلة/);
  await save({ id, activation: '60002' });
  assert.equal(await num(id), 60002);
  // تبع ضبع أو خالد: من غير رقم، وأكتر من واحد عادي
  for (const who of ['khaled', 'khaled', 'dab3']) assert.equal(await num((await save({ for: who })).id!), null);
  await save({ for: 'khaled', activation: '60003' });
  assert.ok((await save({ activation: '60003' })).id);
  // ومن غير رقم وبقى لعميل: لازم رقم، حتى لو الخانة متبعتتش
  const p = (await save({ for: 'dab3' })).id!;
  assert.match((await save({ id: p })).error!, /اكتب رقم التفعيلة/);
  await assert.rejects(as(mona, (q) => q('update app.ads set owner_id = null where id = $1', [p])), /ads_client_number/);
  // الممسوح رقمه يرجع
  await as(dab3, (q) => q('update app.ads set deleted_at = now() where id = $1', [id]));
  assert.ok((await save({ activation: '60002' })).id);
});

test('رقم التفعيلة في اسم الحملة: الشغالة بس، والإعلان المقفول لأ', () => {
  const a = { id: 'x', number: 3, name: 'إعلان', caption: null, client_phone: null, ad_account_id: null, done: false }, c = { name: '3 مطعم', ad_account_id: 'z' };
  assert.equal(matchCampaign({ ...c, running: true }, [a]), 'x');
  assert.equal(matchCampaign({ ...c, running: false }, [a]), null);
  assert.equal(matchCampaign({ ...c, running: true }, [{ ...a, done: true }]), null);
});

test('ضبع يسجل إعلان تبع خالد: يدخل برايفت خالد، وضبع يشوف اللي سجله بس، وكلود لأ', async () => {
  const me = { id: dab3, role: 'admin' as const, private_kind: 'net' as const };
  const f = (o: Record<string, string>) => { const x = new FormData(); for (const [k, v] of Object.entries({ activation: String(++typed), for: 'khaled', name: 'هدية_لخالد', client_phone: '01088000777', client_type: 'old', net: '450', days: '3',
    start_date: '2025-07-01', ad_account_id: acc, post_url: 'https://x.test/dk', ...o })) x.set(k, v); return x; };
  const [s0, l0, c0] = [await as(dab3, (q) => summary(q, '2025-07')), await as(dab3, privateLeft), await as(dab3, (q) => privateEntries(q, '2025-07'))];
  const { id } = await as(dab3, (q) => writeAd(q, me, f({})));
  const [a] = await as(dab3, (q) => listAds(q, { id: id! }));
  assert.deepEqual([a.for, a.owner_id, a.transferred], ['khaled', khaled, null]);
  assert.deepEqual((await as(khaled, (q) => privateEntries(q, '2025-07'))).map((e) => [e.name, e.net]), [['هدية_لخالد', 450]]);
  assert.deepEqual([await as(dab3, (q) => summary(q, '2025-07')), await as(dab3, privateLeft), await as(dab3, (q) => privateEntries(q, '2025-07'))], [s0, l0, c0]);
  assert.equal((await as(dab3, (q) => writeAd(q, me, f({ id: id!, net: '500' })))).id, id);
  // إعلان سجله موظف: ضبع ميحولوش لبرايفت خالد
  const other = await addAd(mona, 'إعلان منى', 1000, 800);
  assert.match((await as(dab3, (q) => writeAd(q, me, f({ id: other.id })))).error!, /اللي سجل/);
  for (const t of TOOLS.filter((t) => t.annotations.readOnlyHint)) {
    const args: any = { get_ad: { number: other.number }, list_entries: { kind: 'ours', month: 'all' }, search_ads: { month: 'all' }, my_private: { month: 'all' } };
    assert.ok(!(await callTool(t.name, args[t.name] ?? {}, claude())).includes('لخالد'), t.name);
  }
  await assert.rejects(tool('get_ad', { ad_id: a.id }), /مفيش إعلان/);
  await assert.rejects(tool('update_ad', { ad_id: a.id, net: 1, confirmed: true }), /مفيش إعلان/);
  // ولا يسجل لخالد من ورا الخانة
  await assert.rejects(tool('add_ad', { activation: 90010, name: 'x', client_phone: '01088000778', client_type: 'old', net: 300, days: 2, ad_account: 'a', post_url: 'https://x.test/k', line: 'khaled', confirmed: true }), /لمين/);
});

test('المشاهد: الشغال ونتايجه بس، من غير فلوس ولا برايفت ولا أي كتابة', async () => {
  const [{ id: v }] = await as(dab3, (q) => q<{ id: string }>(`insert into app.members (role, name, slug, phone, sees_all) values ('viewer','منة','menna','01055500001', true) returning id`));
  const a = await account('watch'), on = await addAd(mona, 'شغال للمشاهد', 5000, 4000, { phone: '01055500010' });
  const done = await addAd(mona, 'مقفول للمشاهد', 1000, 800), old = await addAd(mona, 'خلصت أيامه', 1000, 800, { start: '2025-01-01' });
  await sys((q) => q('update app.ads set completed_at = now() where id = $1', [done.id]));
  await sys((q) => q('update app.ads set ad_account_id = $2 where id = $1', [on.id, a]));
  const priv = (await as(mona, (q) => { const x = new FormData(); for (const [k, w] of Object.entries({ activation: String(++typed), for: 'khaled', name: 'برايفت', client_phone: '01055500011', client_type: 'new', net: '700', days: '5', start_date: cairoToday(), ad_account_id: a, post_url: 'https://x.test/w' })) x.set(k, w);
    return writeAd(q, { id: mona, role: 'staff', private_kind: 'net' }, x); })).id!;
  await sys((q) => ingest(q, parseCsv(head + row('حملة 01055500010', 300, 20) + row('حملة 01055500011', 90, 3) + row('لسه ملهاش إعلان 01055500012', 100, 10)), a, 'site', null));
  const list = await as(v, watchAds), mine = list.filter((x) => x.account === 'watch');
  assert.deepEqual(mine.map((x) => [x.name, x.running, x.spend, x.results[0]?.results, x.results[0]?.cost]).sort(), [['شغال للمشاهد', true, 300, 20, 15], ['لسه ملهاش إعلان 01055500012', true, 100, 10, 10]].sort());
  assert.ok(![done.id, old.id, priv].some((id) => list.some((x) => x.id === id)));
  assert.ok(!Object.keys(mine[0]).some((k) => ['net', 'transferred', 'profit', 'over'].includes(k)));
  // مفيش جدول مفتوحله غير سطره هو
  for (const { t } of await sys((q) => q<{ t: string }>(`select table_name as t from information_schema.tables where table_schema = 'app'`))) {
    const n = await as(v, (q) => q(`select count(*)::int as n from app.${t}`)).then((r: any) => r[0].n, (e) => { assert.match(String(e), /permission denied/); return 0; });
    assert.equal(n, t === 'members' ? 1 : 0, t);
  }
  await denied(addAd(v, 'x', 100, 50));
  for (const s of ['net = 1', 'stopped_on = app.today()', 'deleted_at = now()']) assert.equal((await as(v, (q) => q(`update app.ads set ${s} where id = $1 returning id`, [on.id]))).length, 0);
  await denied(as(v, (q) => q(`insert into app.files (kind, ad_id, path, mime) values ('activation',$1,'pv','image/webp')`, [on.id])));
  assert.match((await as(v, (q) => writeNote(q, on.id, 'x'))).error!, /مش موجود/);
  assert.deepEqual([await as(v, openCampaigns), await as(v, (q) => q('select * from app.loose_campaigns()'))], [[], []]);
  const [c] = await sys((q) => q<any>(`select id from app.campaigns where name like 'لسه ملهاش%'`));
  assert.equal((await as(v, (q) => q<any>('select app.fix_campaign_phone($1, $2) as ok', [c.id, '01055500099'])))[0].ok, false);
  await denied(as(v, (q) => q(`update app.members set role = 'staff' where id = $1 returning id`, [v])).then((r: any) => { if (!r.length) throw new Error('row-level security'); }));
  // الدالة للمشاهد بس، والمتوقف ميشوفش، ومحدش يعمل من موظف أدمن
  assert.equal((await as(mona, watchAds)).length, 0);
  await denied(as(dab3, (q) => q(`update app.members set role = 'admin' where id = $1`, [v])));
  await as(dab3, (q) => q(`update app.members set active = false where id = $1`, [v]));
  assert.equal((await as(v, watchAds)).length, 0);
});

test('برايفت ضبع: الصافي وعدد الأيام مش لازم، والإعلان المستمر ميتحسبش تحويل', async () => {
  const me = { id: dab3, role: 'admin' as const, private_kind: 'net' as const };
  const save = (o: Record<string, string>) => { const f = new FormData(); for (const [k, v] of Object.entries({ kind: 'private', name: 'له_نهاية', date: '2024-02-26', ...o })) f.set(k, v); return as(dab3, (q) => writeEntry(q, me, f)); };
  const get = async (id: string) => (await as(dab3, (q) => privateEntries(q, '2024-02'))).find((e) => e.id === id)!;
  const left = await as(dab3, privateLeft);
  const id = (await save({ net: '300', days: '5' })).id!;
  assert.deepEqual([(await get(id)).ends_on, (await get(id)).days], ['2024-03-02', 5]);
  for (const days of ['0', '1.5', 'كتير', '400']) assert.match((await save({ days })).error!, /من 1 لـ 365/);
  await save({ id, net: '350', days: '5', date: '2024-02-27' });
  assert.equal((await get(id)).ends_on, '2024-03-03');
  await assert.rejects(save({ net: '0' }), /الصافي/);
  // مستمر: من غير صافي ولا أيام
  const on = (await save({ net: '', days: '' })).id!;
  assert.deepEqual((({ net, days, transferred }) => [net, days, transferred])(await get(on)), [null, null, null]);
  assert.equal(await as(dab3, privateLeft), left + 350);
  await tool('save_entry', { kind: 'private', id: on, name: 'لسه مستمر', confirmed: true });
  assert.deepEqual([(await get(on)).name, (await get(on)).net], ['لسه مستمر', null]);
  await tool('save_entry', { kind: 'private', id, amount: 400, confirmed: true });
  assert.deepEqual([(await get(id)).net, (await get(id)).days], [400, 5]);
  const r = await tool('my_private', { month: '2024-02' });
  assert.ok(r.ads.some((e: any) => e.id === on) && !r.transfers.some((e: any) => e.id === on));
  await assert.rejects(tool('save_entry', { kind: 'savings', name: 'x', amount: 1, days: 3, confirmed: true }), /البرايفت بس/);
  await save({ transferred: '50' });
  assert.equal(await as(dab3, privateLeft), left + 350);
});

test('شيت البرايفت: كل حساب لوحده، والقديم من غير حساب ياخد حسابه', async () => {
  const up = (acc: string, rows: string[]) => as(khaled, (q) => ingestPrivate(q, parseCsv('Campaign name,Campaign delivery,Amount spent (EGP)\n' + rows.join('\n')), acc));
  const see = async () => (await as(khaled, privateCampaigns)).map((c) => [c.account, c.name, c.spend, c.running]).sort();
  await as(khaled, (q) => q('delete from app.private_campaigns'));
  await as(khaled, (q) => q("insert into app.private_campaigns (key, name, running, spend) values ($1,'حساب_أ_1',true,10)", [normalize('حساب_أ_1')]));
  await assert.rejects(up(' ', ['حساب_أ_1,active,20']), /اختار الحساب/);
  await up('Acc A', ['حساب_أ_1,active,20']);
  await up('Acc B', ['حساب_ب_1,active,5']);
  assert.deepEqual(await see(), [['Acc A', 'حساب_أ_1', 20, true], ['Acc B', 'حساب_ب_1', 5, true]]); // رفع ب موقفش حملات أ
  await up('acc a ', ['حساب_أ_2,active,7']);
  assert.deepEqual(await see(), [['Acc A', 'حساب_أ_1', 20, false], ['Acc A', 'حساب_أ_2', 7, true], ['Acc B', 'حساب_ب_1', 5, true]]);
  // نفس الشيت اترفع على حساب شركة بعدها: صاحبه لسه يقدر يحدّثه
  await sys((q) => ingest(q, parseCsv('Campaign name,Campaign delivery,Amount spent (EGP)\nحساب_ب_1,active,5'), acc, 'site', null));
  await up('Acc B', ['حساب_ب_1,active,6']);
  await as(khaled, (q) => q('delete from app.private_campaigns'));
});

test('إعلاناتنا: كود فوري هو اللي بيتخصم، وصرف الشيت لنفس الحملة ميتخصمش تاني', async () => {
  const me = { id: dab3, role: 'admin' as const, private_kind: 'net' as const };
  const save = async (o: Record<string, string>) => { const f = new FormData(); for (const [k, v] of Object.entries({ kind: 'ours', name: 'إعلان فوري', date: cairoToday(), ...o })) f.set(k, v); const s = await as(dab3, (q) => writeEntry(q, me, f)); if (s.id) await sys(rebookOurs); return s; };
  const ours = async () => (await as(dab3, (q) => summary(q, null))).ours, o0 = await ours();
  await sys((q) => addOursAccount(q, 'حساب فوري'));
  const [{ id: a }] = await sys((q) => q<any>("select id from app.ad_accounts where name = 'حساب فوري'"));
  const push = (x: number, y: number) => sys((q) => ingest(q, parseCsv(`Campaign name,Campaign delivery,Amount spent (EGP)\nFawry Camp,active,${x}\nغير مكودة,active,${y}`), a, 'site', null));
  await push(0, 0); await push(100, 40);
  assert.equal(await ours(), o0 + 140);
  assert.match((await save({})).error!, /اسم الحملة/);
  const id = (await save({ campaign_name: 'fawry  camp' })).id!;
  assert.equal(await ours(), o0 + 140); // لسه مفيش كود: صرف الشيت هو اللي محسوب
  await assert.rejects(save({ id, amount: '' }), /كود فوري/);
  await save({ id, amount: '500' });
  assert.equal(await ours(), o0 + 540);
  await push(300, 60);
  assert.equal(await ours(), o0 + 560);
  const row = (await as(dab3, (q) => entries(q, 'ours', null))).find((e) => e.id === id)!;
  assert.deepEqual([row.amount, row.campaign_name, row.sheet_spend], [500, 'fawry  camp', 300]);
  await save({ id, name: 'اتغير', campaign_name: 'fawry camp' }); // تعديل الاسم مبيلمسش الكود
  assert.equal(await ours(), o0 + 560);
  await as(dab3, (q) => q('delete from app.our_ads where id = $1', [id])); await sys(rebookOurs);
  assert.equal(await ours(), o0 + 360); // الكود اتمسح: صرف الشيت رجع
});
