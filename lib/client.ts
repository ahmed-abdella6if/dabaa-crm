// اللي العميل بيشوفه برقمه. المحول والصافي والمكسب مبيطلعوش من هنا خالص، ولا البرايفت ولا إعلاناتنا
import type { Q } from './db.ts';
import { POST_PREFIX } from './match.ts';
import { withoutPhone } from './text.ts';

export type ClientAd = {
  name: string; number: number | null; caption: string | null; remaining: number | null; days: number | null;
  spend: number | null; pct: number | null; results: number | null; result_type: string | null;
  /** سعر الرسالة أو البيع، من صرف الحملة نفسها */
  cost: number | null;
  reach: number | null; impressions: number | null; updated_at: string | null; swapped_on: string | null;
  /** زي ما هي في الشيت */
  budget: number | null; budget_type: 'daily' | 'lifetime' | null; starts: string | null; ends: string | null;
  /** هيصرف كام في المدة كلها */
  planned: number | null;
};
/** kind: swap = إعلان اتبدّل. inner = صرفه محسوب جوه الإعلان اللي بعده */
export type PastAd = { kind: 'ad' | 'swap' | 'campaign'; name: string; number: number | null; day: string; ends: string | null; spend: number | null; results: number | null; result_type: string | null; cost: number | null; inner: boolean };

const COST = '(c.spend / nullif(c.results, 0))::float8';
const top = (where: string) => `left join lateral (select sum(results)::float8 as results, result_type, (sum(spend) filter (where results is not null) / nullif(sum(results), 0))::float8 as cost from app.campaigns where ${where}
  group by result_type order by sum(spend) desc limit 1) top on true`;
const MINE = `(a.client_phone = $1 or (a.client_phone is null and exists (select 1 from app.campaigns c where c.ad_id = a.id and coalesce(c.phone_fix, c.phone) = $1)))`;
const LOOSE = `c.link is null and coalesce(c.phone_fix, c.phone) = $1`;
const at = (c: string) => `to_char(${c} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') as updated_at`;

// إعلانات العميل. camps = حملاتها الحالية، و live = شغال فعلًا، حتى لو أيامه على الموقع خلصت والحملة لسه شغالة على ميتا
const ADS = `mine as (select a.*, k.camps, k.ends_on, a.status = 'active' or (a.status = 'waiting' and a.stopped_on is null and k.on_meta) as live,
    w.day as swap_day, w.spent as swap_spent
  from app.ads_v a
  left join lateral (select count(*)::int as camps, max(ends_on) as ends_on, coalesce(bool_or(running and coalesce(ends_on > app.today(), true)), false) as on_meta
    from app.campaigns where ad_id = a.id and swap_id is null) k on true
  left join lateral (select (max(at) at time zone 'Africa/Cairo')::date as day, coalesce(sum(spend), 0)::float8 as spent from app.ad_swaps where ad_id = a.id) w on true
  where ${MINE})`;
/** ميزانية اليوم × الأيام. لو اتصرف أكتر منه بكتير يبقى الحسبة مش مظبوطة ومبيظهرش */
const planned = (sum: string, spend: string) => `left join lateral (select x.planned::float8 as planned from (select ${sum} as planned) x
      where x.planned > 0 and coalesce(${spend}, 0) <= x.planned * 1.1) p on true`;
const DAYS = `a.start_date + a.days - coalesce(a.swap_day, a.start_date)`;
const DATES = `case when a.status = 'active' then a.remaining end as remaining, a.days, a.start_date::text as starts`;

/** بصلاحية النظام، بعد ما الرقم يتراجع */
export async function clientBoard(q: Q, phone: string) {
  const tidy = <T extends { name: string }>(a: T): T => ({ ...a, name: withoutPhone(a.name.replace(POST_PREFIX, '')) || 'إعلانك' });
  // إعلان عليه حملة واحدة، أو لسه من غير حملات
  const single = await q<ClientAd & { camps: number }>(`with ${ADS}
    select a.camps, a.name, a.number, a.caption, a.spend, ${DATES},
      case when a.status = 'active' then a.start_date + a.days else a.ends_on end::text as ends,
      case when a.spend is not null then least(100, round(a.spend / coalesce(p.planned, a.net) * 100))::int end as pct, p.planned,
      c.results::float8 as results, c.result_type, ${COST} as cost, c.reach::float8 as reach, c.impressions::float8 as impressions, ${at('c.updated_at')},
      a.swap_day::text as swapped_on, case when c.running then c.budget end::float8 as budget, case when c.running then c.budget_type end as budget_type
    from mine a left join app.campaigns c on c.ad_id = a.id and c.swap_id is null
    -- لو اتبدّل: اللي القديم صرفه + أيام الجديد
    ${planned(`case when a.status = 'active' and c.running then a.swap_spent + c.budget * case c.budget_type when 'daily' then ${DAYS} else 1 end end`, 'a.spend')}
    where a.live and a.camps <= 1 order by a.start_date desc limit 30`, [phone]);
  // كذا حملة على نفس الإعلان (العميل حوّل مرة واحدة): كل حملة لوحدها
  const each = await q<ClientAd & { ad: string }>(`with ${ADS}
    select a.id as ad, c.name, a.number, null as caption, c.spend::float8 as spend, ${DATES},
      case when a.status = 'active' then a.start_date + a.days else c.ends_on end::text as ends,
      case when p.planned is not null then least(100, round(c.spend / p.planned * 100))::int end as pct, p.planned,
      c.results::float8 as results, c.result_type, ${COST} as cost, c.reach::float8 as reach, c.impressions::float8 as impressions, ${at('c.updated_at')},
      null as swapped_on, c.budget::float8 as budget, c.budget_type
    from mine a join app.campaigns c on c.ad_id = a.id and c.swap_id is null
    ${planned(`case when a.status = 'active' then c.budget * case c.budget_type when 'daily' then ${DAYS} else 1 end end`, 'c.spend')}
    where a.live and a.camps > 1 and c.running order by a.start_date desc, c.spend desc limit 60`, [phone]);
  // حملات عليها الرقم في اسمها ولسه متسجلتش كإعلان
  const loose = await q<ClientAd>(`
    select c.name, null as number, null as caption, null as remaining, null as days, c.spend::float8 as spend,
      case when p.planned is not null then least(100, round(c.spend / p.planned * 100))::int end as pct, p.planned,
      c.results::float8 as results, c.result_type, ${COST} as cost, c.reach::float8 as reach, c.impressions::float8 as impressions, ${at('c.updated_at')}, null as swapped_on,
      c.budget::float8 as budget, c.budget_type, c.starts_on::text as starts, c.ends_on::text as ends
    from app.campaigns c
    ${planned(`c.budget * case c.budget_type when 'daily' then c.ends_on - c.starts_on else 1 end`, 'c.spend')}
    where ${LOOSE} and c.running order by c.spend desc limit 60`, [phone]);
  // إعلانات متسجلة من غير حملات، وحملات بنفس الرقم من غير إعلان: هما نفس الإعلانات، فمنكررهمش بكروت فاضية
  const empty = (a: { camps: number; spend: number | null }) => a.camps === 0 && a.spend == null;
  const spare = loose.length + each.length - new Set(each.map((a) => a.ad)).size;
  const hide = spare > 0 && spare >= single.filter(empty).length;
  const ads = [...single.filter((a) => !(hide && empty(a))).map(({ camps: _, ...a }) => a), ...each.map(({ ad: _, ...a }) => a), ...loose].map(tidy);
  const past = (await q<PastAd>(`with ${ADS} select * from (
      select 'ad' as kind, a.name, a.number, a.start_date::text as day,
        least(a.start_date + a.days, a.stopped_on, (a.completed_at at time zone 'Africa/Cairo')::date)::text as ends, a.spend, top.results, top.result_type, top.cost, false as "inner"
      from mine a ${top('ad_id = a.id and swap_id is null')} where not a.live and a.camps <= 1
      union all
      select case when a.live then 'campaign' else 'ad' end, c.name, a.number,
        (case when a.live then (c.updated_at at time zone 'Africa/Cairo')::date else a.start_date end)::text,
        case when not a.live then least(a.start_date + a.days, a.stopped_on, (a.completed_at at time zone 'Africa/Cairo')::date) end::text,
        c.spend::float8, c.results::float8, c.result_type, ${COST}, false
      from mine a join app.campaigns c on c.ad_id = a.id and c.swap_id is null where a.camps > 1 and not (a.live and c.running)
      union all
      select 'swap', s.name, a.number, (s.at at time zone 'Africa/Cairo')::date::text, null, s.spend::float8, top.results, top.result_type, top.cost, a.camps <= 1
      from app.ad_swaps s join mine a on a.id = s.ad_id ${top('swap_id = s.id')}
      union all
      select 'campaign', c.name, null, (c.updated_at at time zone 'Africa/Cairo')::date::text, null, c.spend::float8, c.results::float8, c.result_type, ${COST}, false
      from app.campaigns c where ${LOOSE} and not c.running) x order by day desc limit 300`, [phone])).map(tidy);
  const total = [...ads, ...past.filter((p) => !p.inner)].reduce((s, a) => s + (a.spend ?? 0), 0);
  return { ads, past, total };
}
