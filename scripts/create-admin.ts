// حساب أدمن (ضبع أو خالد) أو تغيير باسورده لو نسيه:
// npm run admin -- "ضبع" dab3@example.com net       (net = شكل برايفت ضبع، balance = شكل برايفت خالد)
import { createInterface } from 'node:readline/promises';
import { asSystem, getDb } from '../lib/db.ts';
import { hashPassword } from '../lib/crypto.ts';
const [name, email, kind = 'net'] = process.argv.slice(2);
if (!name || !email?.includes('@') || !['net', 'balance'].includes(kind)) throw new Error('الاستخدام: npm run admin -- "الاسم" الإيميل net|balance');
const rl = createInterface({ input: process.stdin, output: process.stdout });
const pw = await rl.question('الباسورد (10 حروف أو أكتر): ');
rl.close();
if (pw.length < 10) throw new Error('الباسورد قصير');
const hash = await hashPassword(pw);
await asSystem(async (q) => {
  const [m] = await q<{ id: string }>(`insert into app.members (role, name, email, password_hash, private_kind) values ('admin',$1,$2,$3,$4)
    on conflict (email) do update set name=excluded.name, password_hash=excluded.password_hash, private_kind=excluded.private_kind returning id`, [name, email.toLowerCase(), hash, kind]);
  await q('delete from app.sessions where member_id=$1', [m.id]);
});
console.log('تم.');
await (await getDb()).close();
