// شيت البرايفت. كل حاجة هنا بصلاحية صاحبه نفسه، فالداتابيز بتمنع أي حد تاني
import type { Q } from './db.ts';
import { SheetError, type Sheet } from './sheet.ts';

export type PrivateCampaign = { /** الحساب الإعلاني. '' = اترفع من غير حساب */ account: string; key: string; name: string; running: boolean; spend: number; results: number | null; result_type: string | null;
  budget: number | null; budget_type: 'daily' | 'lifetime' | null; ends_on: string | null; updated_at: string };

export const privateCampaigns = (q: Q) => q<PrivateCampaign>(`select account, key, name, running, spend::float8 as spend, results::float8 as results, result_type,
  budget::float8 as budget, budget_type, ends_on::text as ends_on, to_char(updated_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') as updated_at
  from app.private_campaigns order by running desc, spend desc limit 500`);

export async function ingestPrivate(q: Q, sheet: Sheet, account: string): Promise<number> {
  account = account.trim().replace(/\s+/g, ' ').slice(0, 100);
  if (!account) throw new SheetError('اختار الحساب الإعلاني.');
  // نفس الاسم بحروف كبيرة أو صغيرة = نفس الحساب
  account = (await q<{ account: string }>('select account from app.private_campaigns where lower(account) = lower($1) limit 1', [account]))[0]?.account ?? account;
  const keys = JSON.stringify(sheet.rows.map((r) => r.key));
  const [{ n }] = await q<{ n: number }>(`select count(distinct key)::int as n from app.campaigns
    where private_owner is null and key in (select jsonb_array_elements_text($1::text::jsonb))`, [keys]);
  const mine = new Set((await q<{ key: string }>('select key from app.private_campaigns')).map((c) => c.key));
  // حملات عنده في البرايفت من قبل: شيته هو، حتى لو اترفع على حساب شركة كمان
  if (n * 2 > sheet.rows.length && sheet.rows.filter((r) => mine.has(r.key)).length * 2 < sheet.rows.length) throw new SheetError('ده شكله شيت الشركة، مش البرايفت. ارفعه من صفحة نتائج الصرف.');
  // اللي اترفع زمان من غير حساب ياخد حسابه من أول شيت يظهر فيه
  await q(`update app.private_campaigns p set account = $1 where account = '' and key in (select jsonb_array_elements_text($2::text::jsonb))
    and not exists (select 1 from app.private_campaigns x where x.account = $1 and x.key = p.key)`, [account, keys]);
  const old = new Map((await q<{ key: string; spend: number }>('select key, spend::float8 as spend from app.private_campaigns where account = $1', [account])).map((c) => [c.key, c.spend]));
  const known = sheet.rows.filter((r) => (old.get(r.key) ?? 0) > 1), fell = known.filter((r) => r.spend < old.get(r.key)! - 1);
  if (fell.length && fell.length * 2 >= known.length) throw new SheetError('الصرف في الشيت ده أقل من اللي متسجل. اتأكد إن المدة Maximum وإنك مختار الحساب الصح.');
  await q(`insert into app.private_campaigns (account, key, name, running, spend, results, result_type, budget, budget_type, ends_on)
    select $2, r.key, r.name, r.running, r.spend, r.results, r.result_type, r.budget, r.budget_type, r.ends_on
    from jsonb_to_recordset($1::text::jsonb) as r(key text, name text, running boolean, spend numeric, results numeric, result_type text,
      budget numeric, budget_type text, ends_on date)
    on conflict (owner_id, account, key) do update set name = excluded.name, running = excluded.running, spend = excluded.spend, results = excluded.results,
      result_type = excluded.result_type, budget = excluded.budget, budget_type = excluded.budget_type, ends_on = excluded.ends_on, updated_at = now()`,
  [JSON.stringify(sheet.rows), account]);
  await q(`update app.private_campaigns set running = false where running and account = $2 and key not in (select jsonb_array_elements_text($1::text::jsonb))`, [keys, account]);
  return sheet.rows.length;
}
