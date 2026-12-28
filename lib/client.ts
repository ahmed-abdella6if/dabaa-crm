// اللي العميل بيشوفه برقمه. المحول والصافي والمكسب مبيطلعوش من هنا خالص، ولا البرايفت ولا إعلاناتنا
import type { Q } from './db.ts';
import { POST_PREFIX } from './match.ts';
import { withoutPhone } from './text.ts';

export type ClientAd = {
  name: string; number: number | null; caption: string | null; remaining: number | null; days: number | null;
  spend: number | null; pct: number | null; results: number | null; result_type: string | null;
  reach: number | null; impressions: number | null; updated_at: string | null; swapped_on: string | null;
  /** زي ما هي في الشيت */
  budget: number | null; budget_type: 'daily' | 'lifetime' | null; starts: string | null; ends: string | null;
};
/** kind: swap = إعلان اتبدّل، وصرفه محسوب جوه الإعلان اللي بعده */
export type PastAd = { kind: 'ad' | 'swap' | 'campaign'; name: string; number: number | null; day: string; ends: string | null; spend: number | null; results: number | null; result_type: string | null };

const top = (where: string) => `left join lateral (select sum(results)::float8 as results, result_type from app.campaigns where ${where}
  group by result_type order by sum(spend) desc limit 1) top on true`;
const MINE = `(a.client_phone = $1 or (a.client_phone is null and exists (select 1 from app.campaigns c where c.ad_id = a.id and coalesce(c.phone_fix, c.phone) = $1)))`;
const LOOSE = `c.link is null and coalesce(c.phone_fix, c.phone) = $1`;
const at = (c: string) => `to_char(${c} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') as updated_at`;

/** بصلاحية النظام، بعد ما الرقم يتراجع */
export async function clientBoard(q: Q, phone: string) {
  const tidy = <T extends { name: string }>(a: T): T => ({ ...a, name: withoutPhone(a.name.replace(POST_PREFIX, '')) || 'إعلانك' });
  const ads = [
    ...await q<ClientAd>(`
    select a.name, a.number, a.caption, a.remaining, a.days, a.spend,
      case when a.spend is not null then least(100, round(a.spend / a.net * 100))::int end as pct,
      top.results, top.result_type, s.reach::float8 as reach, s.impressions::float8 as impressions, ${at('s.updated_at')},
      (select (max(at) at time zone 'Africa/Cairo')::date::text from app.ad_swaps where ad_id = a.id) as swapped_on,
      b.budget, b.budget_type, a.start_date::text as starts, (a.start_date + a.days)::text as ends
    from app.ads_v a
    left join lateral (select sum(reach) as reach, sum(impressions) as impressions, max(updated_at) as updated_at
      from app.campaigns where ad_id = a.id and swap_id is null) s on true
    -- كذا حملة لنفس الإعلان: تتجمع لو كلها معروفة ومن نفس النوع
    left join lateral (select sum(budget)::float8 as budget, min(budget_type) as budget_type from app.campaigns
      where ad_id = a.id and swap_id is null and running having count(budget) = count(*) and count(distinct budget_type) = 1) b on true
    ${top('ad_id = a.id and swap_id is null')}
    where ${MINE} and a.status = 'active' order by a.start_date desc limit 30`, [phone]),
    // حملات عليها الرقم في اسمها ولسه متسجلتش كإعلان
    ...await q<ClientAd>(`
    select c.name, null as number, null as caption, null as remaining, null as days, c.spend::float8 as spend, null as pct,
      c.results::float8 as results, c.result_type, c.reach::float8 as reach, c.impressions::float8 as impressions, ${at('c.updated_at')}, null as swapped_on,
      c.budget::float8 as budget, c.budget_type, c.starts_on::text as starts, c.ends_on::text as ends
    from app.campaigns c where ${LOOSE} and c.running order by c.spend desc limit 30`, [phone]),
  ].map(tidy);
  const past = (await q<PastAd>(`select * from (
      select 'ad' as kind, a.name, a.number, a.start_date::text as day,
        least(a.start_date + a.days, a.stopped_on, (a.completed_at at time zone 'Africa/Cairo')::date)::text as ends, a.spend, top.results, top.result_type
      from app.ads_v a ${top('ad_id = a.id and swap_id is null')} where ${MINE} and a.status <> 'active'
      union all
      select 'swap', s.name, a.number, (s.at at time zone 'Africa/Cairo')::date::text, null, s.spend::float8, top.results, top.result_type
      from app.ad_swaps s join app.ads_v a on a.id = s.ad_id ${top('swap_id = s.id')} where ${MINE}
      union all
      select 'campaign', c.name, null, (c.updated_at at time zone 'Africa/Cairo')::date::text, null, c.spend::float8, c.results::float8, c.result_type
      from app.campaigns c where ${LOOSE} and not c.running) x order by day desc limit 300`, [phone])).map(tidy);
  const total = [...ads, ...past.filter((p) => p.kind !== 'swap')].reduce((s, a) => s + (a.spend ?? 0), 0);
  return { ads, past, total };
}
