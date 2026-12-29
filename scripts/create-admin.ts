// حساب ضبع أو خالد، ولينك يختار منه الباسورد بنفسه. نفس الأمر لو نسي الباسورد:
// npm run admin -- "ضبع" الإيميل net       (net = شكل برايفت ضبع، balance = شكل برايفت خالد)
import { asSystem, getDb } from '../lib/db.ts';
import { inviteAdmin } from '../lib/invite.ts';
import { SITE } from '../lib/text.ts';
const [name, email, kind = ''] = process.argv.slice(2);
if (!name || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email ?? '') || !['net', 'balance'].includes(kind)) {
  console.error('الاستخدام: npm run admin -- "الاسم" الإيميل net|balance');
  process.exit(1);
}
const token = await asSystem((q) => inviteAdmin(q, name, email, kind));
await (await getDb()).close();
const site = (process.env.SITE_URL || SITE).replace(/\/$/, '');
console.log(`\nابعت اللينك ده لـ ${name} بس. بيشتغل مرة واحدة ولمدة 7 أيام:\n\n${site}/setup/${token}\n`);
