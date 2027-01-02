// الحساب الإعلاني بتاع إعلانات الشركة نفسها
import type { Q } from './db.ts';
import { SheetError, type Sheet } from './sheet.ts';

export type OursCampaign = { key: string; name: string; running: boolean; spend: number; old_spend: number; results: number | null; result_type: string | null;
  budget: number | null; budget_type: 'daily' | 'lifetime' | null; ends_on: string | null; updated_at: string };
export type OursAccount = { id: string; name: string; at: string | null };

export const oursAccounts = (q: Q) => q<OursAccount>(`select a.id, a.name,
  (select to_char(max(u.at) at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') from app.sheet_uploads u where u.ad_account_id = a.id) as at
  from app.ad_accounts a where a.ours and a.active order by a.name`);
export const oursCampaigns = (q: Q) => q<OursCampaign>(`select c.id::text as key, c.name, c.running, c.spend::float8 as spend, coalesce(c.old_spend, 0)::float8 as old_spend,
  c.results::float8 as results, c.result_type, c.budget::float8 as budget, c.budget_type, c.ends_on::text as ends_on, to_char(c.updated_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') as updated_at
  from app.campaigns c join app.ad_accounts a on a.id = c.ad_account_id where a.ours and c.link = 'ours' order by c.running desc, c.spend desc limit 500`);

/** بصلاحية النظام. حساب متضاف من قبل وفاضي بيتحوّل، لكن اللي عليه شغل عملاء لأ */
export async function addOursAccount(q: Q, name: string): Promise<string | null> {
  const [a] = await q<{ id: string; ours: boolean; used: boolean }>(`select id, ours, exists (select 1 from app.campaigns where ad_account_id = a.id)
    or exists (select 1 from app.ads where ad_account_id = a.id) as used from app.ad_accounts a where lower(trim(name)) = lower($1) for update`, [name]);
  if (a?.ours) { await q('update app.ad_accounts set active = true where id = $1', [a.id]); return null; }
  if (a?.used) return 'الحساب ده عليه حملات أو إعلانات عملاء، فمينفعش يبقى لإعلاناتنا.';
  if (a) await q('update app.ad_accounts set ours = true, active = true where id = $1', [a.id]);
  else await q('insert into app.ad_accounts (name, ours) values ($1, true)', [name]);
  return null;
}

/** شيت العملاء ميترفعش على حساب إعلاناتنا، ولا العكس */
export async function checkSide(q: Q, sheet: Sheet, ours: boolean) {
  const [{ n }] = await q<{ n: number }>(`select count(distinct c.key)::int as n from app.campaigns c join app.ad_accounts a on a.id = c.ad_account_id
    where a.ours <> $1 and c.key in (select jsonb_array_elements_text($2::text::jsonb))`, [ours, JSON.stringify(sheet.rows.map((r) => r.key))]);
  if (n * 2 > sheet.rows.length) throw new SheetError(ours ? 'ده شكله شيت العملاء، مش إعلاناتنا. اتأكد من الملف.' : 'ده شكله شيت إعلاناتنا. ارفعه من صفحة إعلاناتنا.');
}

/** الحملة دي مكتوب لها كود فوري، فالكود هو اللي بيتخصم مش صرف الشيت */
export const CODED = `exists (select 1 from app.our_ads m where m.campaign_key = c.key and m.spend > 0)`;
/** حملات على حسابات العملاء اتعلّم عليها إعلاناتنا */
export const bookLinked = (q: Q) => q(`update app.our_ads o set spend = s.spend
  from (select our_ad_id, sum(case when ${CODED} then 0 else spend end) as spend from app.campaigns c where link = 'ours' group by our_ad_id) s
  where o.id = s.our_ad_id and o.spend is distinct from s.spend`);
/** بصلاحية النظام، بعد ما سطر في إعلاناتنا يتكتب أو يتمسح */
export async function rebookOurs(q: Q) {
  for (const a of await q<{ id: string }>('select id from app.ad_accounts where ours')) await bookOurs(q, a.id, false, null);
  await bookLinked(q);
}

/** بعد تسجيل الشيت: صرف كل حملة من ساعة أول شيت يتقسم على الشهور. first = أول شيت على الحساب */
export async function bookOurs(q: Q, accountId: string, first: boolean, until: string | null) {
  await q(`update app.campaigns set link = 'ours', old_spend = case when $2 then spend else 0 end where ad_account_id = $1 and link is null`, [accountId, first]);
  await q(`delete from app.our_ads o using app.campaigns c where o.campaign_id = c.id and c.ad_account_id = $1 and ${CODED}`, [accountId]);
  // الشهر ده = الصرف كله − القديم − اللي اتسجل في الشهور التانية. رفع نفس الشيت مرتين مبيزودش حاجة
  const day = `least(coalesce($2::date, app.today()), app.today())`;
  await q(`with s as (select c.id, c.name, r.id as row_id, greatest(0, c.spend - coalesce(c.old_spend, 0) - coalesce((select sum(o.spend) from app.our_ads o
          where o.campaign_id = c.id and to_char(o.date, 'YYYY-MM') <> to_char(${day}, 'YYYY-MM')), 0)) as spend
      from app.campaigns c left join app.our_ads r on r.campaign_id = c.id and to_char(r.date, 'YYYY-MM') = to_char(${day}, 'YYYY-MM')
      where c.ad_account_id = $1 and c.link = 'ours' and not ${CODED}),
    u as (update app.our_ads o set spend = s.spend, name = s.name from s where o.id = s.row_id)
    insert into app.our_ads (name, spend, date, campaign_id) select name, spend, ${day}, id from s where row_id is null and spend > 0`, [accountId, until]);
}
