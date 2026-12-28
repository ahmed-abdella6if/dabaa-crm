// بداية للتجربة على الجهاز بس: الحسابات والموظفين، وشيت حقيقي من Ads Manager. من غير أي إعلانات.
// npm run seed -- "مسار الشيت" "اسم الحساب الإعلاني"      (اقفل الموقع قبلها)
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { asMember, asSystem, getDb } from '../lib/db.ts';
import { hashPassword } from '../lib/crypto.ts';
import { ingest } from '../lib/ingest.ts';
import { parseFile } from '../lib/sheet.ts';

export const DEMO = { password: 'demo-aldab3-local', dab3: 'dab3@demo.test', khaled: 'khaled@demo.test' };
if (process.env.DATABASE_URL) throw new Error('بيانات التجربة للجهاز بس. شيل DATABASE_URL.');
if (existsSync(join(process.cwd(), '.data', 'pg'))) throw new Error('فيه بيانات موجودة في .data. لو عايز تبدأ من جديد امسح الفولدر بنفسك.');
const [file, account = 'ملابس'] = process.argv.slice(2);
const sheet = file ? await parseFile(file, new Uint8Array(readFileSync(file))) : null;

const hash = await hashPassword(DEMO.password);
const dab3 = await asSystem(async (q) => {
  const add = async (n: string, e: string, k: string) => (await q<{ id: string }>(
    `insert into app.members (role,name,email,password_hash,private_kind) values ('admin',$1,$2,$3,$4) returning id`, [n, e, hash, k]))[0].id;
  const id = await add('ضبع', DEMO.dab3, 'net');
  await add('خالد', DEMO.khaled, 'balance');
  return id;
});
const acc = await asMember(dab3, async (q) => {
  for (const [n, s, p] of [['منى', 'mona', '01000000001'], ['جنى', 'jana', '01000000002'], ['ميدو', 'mido', '01000000003']])
    await q(`insert into app.members (role,name,slug,phone) values ('staff',$1,$2,$3)`, [n, s, p]);
  return (await q<{ id: string }>('insert into app.ad_accounts (name) values ($1) returning id', [account]))[0].id;
});
if (sheet) console.log(await asSystem((q) => ingest(q, sheet, acc, 'site', dab3)));
await (await getDb()).close();
console.log('جاهز. بيانات الدخول في أول scripts/seed-demo.ts');
