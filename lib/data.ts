import type { Q } from './db.ts';

export type Shot = { id: string; kind: string };
export type Swap = { id: string; day: string; name: string; caption: string | null; post_url: string | null; spend: number; stop_shot: string | null; act_shot: string | null };
export type AdFor = 'client' | 'main' | 'menna' | 'dab3' | 'khaled';
export type Ad = {
  /** رقم التفعيلة. إعلان تبع ضبع أو خالد ملوش */
  id: string; number: number | null; name: string; client_phone: string | null; caption: string | null; client_type: 'new' | 'old';
  transferred: number | null; net: number; spend: number | null; days: number; start_date: string; stopped_on: string | null;
  ad_account_id: string | null; account_name: string | null; created_by: string; created_by_name: string;
  status: 'active' | 'waiting' | 'done'; remaining: number; over: number; profit: number | null;
  /** إعلان تبع ضبع أو خالد: بالصافي بس وبره حسابات الشركة. null = إعلان عميل */
  owner_id: string | null; for: AdFor;
  notes: { id: string; body: string; at: string; by: string; by_id: string; reviews: { id: string; name: string }[] }[];
  post_url: string | null; swaps: Swap[];
  /** اللينكات القديمة، الأحدث الأول. الحالي في post_url */
  links: { url: string; day: string; by: string | null }[]; link_day: string | null; link_by: string | null;
  shots: Shot[]; reviews: string[];
  /** نتايج الحملة الحالية من الشيت، وسعر الواحدة */
  results: { type: string | null; results: number; cost: number | null }[];
};

const AD = `select v.id, v.number, v.name, v.client_phone, v.caption, v.client_type, v.transferred, v.net, v.spend, v.days,
  v.start_date::text as start_date, v.stopped_on::text as stopped_on, v.ad_account_id, v.account_name, v.created_by, v.created_by_name,
  v.status, v.remaining, v.over, v.profit, v.post_url, v.owner_id,
  case when v.owner_id is null then coalesce(v.line, 'client') when v.owner_id = app.partner('net') then 'dab3' else 'khaled' end as for,
  coalesce((select json_agg(json_build_object('id', n.id, 'body', n.body, 'at', to_char(n.at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'), 'by', app.member_name(n.created_by), 'by_id', n.created_by,
      'reviews', coalesce((select json_agg(json_build_object('id', r.member_id, 'name', app.member_name(r.member_id)) order by r.at) from app.note_reviews r where r.note_id = n.id), '[]'::json)) order by n.at desc)
    from app.ad_notes n where n.ad_id = v.id), '[]') as notes,
  coalesce((select json_agg(f) from (select distinct on (kind) id, kind from app.files where ad_id = v.id
      -- بعد التبديل، التفعيل القديم بيروح لسجل القديم
      and (kind <> 'activation' or created_at >= coalesce((select max(at) from app.ad_swaps where ad_id = v.id), '-infinity'))
    order by kind, created_at desc) f), '[]') as shots,
  coalesce((select json_agg(json_build_object('id', s.id, 'day', (s.at at time zone 'Africa/Cairo')::date, 'name', s.name, 'caption', s.caption,
      'post_url', s.post_url, 'spend', s.spend::float8,
      'stop_shot', (select f.id from app.files f where f.ad_id = s.ad_id and f.kind = 'swap' and f.created_at >= s.at and (s.next is null or f.created_at < s.next) order by f.created_at desc limit 1),
      'act_shot', (select f.id from app.files f where f.ad_id = s.ad_id and f.kind = 'activation' and f.created_at < s.at and (s.prev is null or f.created_at >= s.prev) order by f.created_at desc limit 1)
    ) order by s.at desc) from (select *, lead(at) over (order by at) as next, lag(at) over (order by at) as prev from app.ad_swaps where ad_id = v.id) s), '[]') as swaps,
  coalesce((select json_agg(json_build_object('url', l.url, 'day', (l.at at time zone 'Africa/Cairo')::date, 'by', app.member_name(l.created_by)) order by l.id desc)
    from (select distinct on (url) * from app.ad_links where ad_id = v.id order by url, id desc) l where l.url is distinct from v.post_url), '[]') as links,
  cur.day as link_day, cur.by as link_by,
  coalesce((select json_agg(member_id) from app.ad_reviews where ad_id = v.id), '[]') as reviews,
  coalesce((select json_agg(json_build_object('type', r.result_type, 'results', r.results, 'cost', r.spend / nullif(r.results, 0)) order by r.spend desc)
    from (select result_type, sum(results) as results, sum(spend) as spend from app.ad_campaigns(v.id) where results is not null group by 1) r), '[]') as results
  from app.ads_v v
  left join lateral (select (at at time zone 'Africa/Cairo')::date::text as day, app.member_name(created_by) as by
    from app.ad_links where ad_id = v.id and url = v.post_url order by id desc limit 1) cur on true`;

/** $1 = شهر YYYY-MM أو null = من الأول */
const inMonth = (col: string) => `($1::text is null or to_char(${col}, 'YYYY-MM') = $1)`;

export async function listAds(q: Q, f: { month?: string | null; day?: string; status?: string; search?: string; id?: string }) {
  const w: string[] = [], p: unknown[] = [];
  const add = (sql: string, v: unknown) => { p.push(v); w.push(sql.replaceAll('?', `$${p.length}`)); };
  if (f.id) add('v.id = ?', f.id);
  if (f.month) add(`to_char(v.start_date, 'YYYY-MM') = ?`, f.month);
  if (f.day) add('v.start_date = ?::date', f.day);
  if (f.status) add('v.status = ?', f.status);
  if (f.search) add(`(strpos(lower(v.name), lower(?)) > 0 or v.number::text = ltrim(?, '#') or strpos(v.client_phone, ?) > 0)`, f.search);
  return q<Ad>(`${AD} ${w.length ? 'where ' + w.join(' and ') : ''} order by v.start_date desc, v.number desc nulls last, v.created_at desc limit 200`, p);
}

/** حملات الإعلان كل واحدة لوحدها، لأي حد مسموحله يشوف الإعلان */
export const adCampaigns = (q: Q, id: string) => q<{ id: string; name: string; running: boolean; spend: number; results: number | null; result_type: string | null }>('select * from app.ad_campaigns($1)', [id]);

export async function counts(q: Q) {
  const [r] = await q<{ active: number; waiting: number; unpaid: number; to_close: number; today: number; today_company: number; today_profit: number }>(`select
    count(*) filter (where status='active')::int as active, count(*) filter (where status='waiting')::int as waiting,
    count(*) filter (where status='active' and transferred is null and owner_id is null)::int as unpaid,
    count(*) filter (where start_date = app.today())::int as today,
    count(*) filter (where start_date = app.today() and owner_id is null)::int as today_company,
    coalesce(sum(profit) filter (where start_date = app.today()),0)::float8 as today_profit,
    (select count(distinct c.ad_id)::int from app.campaigns c join app.ads a on a.id=c.ad_id where c.link='ad' and c.running and a.spend >= a.net) as to_close
    from app.ads_v`);
  return r;
}

export async function summary(q: Q, month: string | null) {
  // اللي محولش مش بيدخل في الصافي ولا المكسب
  const [a] = await q<{ count: number; transferred: number; net: number; over: number; profit: number;
    new_count: number; new_transferred: number; new_profit: number; old_count: number; old_transferred: number; old_profit: number }>(`select
    count(*)::int as count, coalesce(sum(transferred),0)::float8 as transferred,
    coalesce(sum(net) filter (where transferred is not null),0)::float8 as net,
    coalesce(sum(over) filter (where transferred is not null),0)::float8 as over, coalesce(sum(profit),0)::float8 as profit,
    count(*) filter (where client_type='new')::int as new_count,
    coalesce(sum(transferred) filter (where client_type='new'),0)::float8 as new_transferred,
    coalesce(sum(profit) filter (where client_type='new'),0)::float8 as new_profit,
    count(*) filter (where client_type='old')::int as old_count,
    coalesce(sum(transferred) filter (where client_type='old'),0)::float8 as old_transferred,
    coalesce(sum(profit) filter (where client_type='old'),0)::float8 as old_profit
    from app.ads_v where owner_id is null and ${inMonth('start_date')}`, [month]);
  const [o] = await q<{ obligations: number; ours: number; savings: number }>(`select
    (select coalesce(sum(amount),0)::float8 from app.obligations where ${inMonth('date')}) as obligations,
    (select coalesce(sum(spend),0)::float8 from app.our_ads where ${inMonth('date')}) as ours,
    (select coalesce(sum(amount),0)::float8 from app.savings where ${inMonth('date')}) as savings`, [month]);
  const clear = a.profit - o.obligations - o.ours;
  return { ...a, ...o, clear, left: clear - o.savings };
}

export type Day = { day: number; count: number; transferred: number; profit: number; obligations: number; ours: number; costs: number; clear: number };
/** مجموع clear في الشهر = صافي المكسب بعد المصاريف في summary */
export const daily = (q: Q, month: string) => q<Day>(`select extract(day from d)::int as day, sum(n)::int as count, sum(tr)::float8 as transferred, sum(p)::float8 as profit,
    sum(ob)::float8 as obligations, sum(us)::float8 as ours, sum(ob + us)::float8 as costs, (sum(p)::numeric - sum(ob + us))::float8 as clear
  from (select start_date as d, 1 as n, coalesce(transferred, 0)::numeric as tr, coalesce(profit, 0)::numeric as p, 0::numeric as ob, 0::numeric as us from app.ads_v where owner_id is null
    union all select date, 0, 0, 0, amount, 0 from app.obligations
    union all select date, 0, 0, 0, 0, coalesce(spend, 0) from app.our_ads) x
  where to_char(d, 'YYYY-MM') = $1 group by d having sum(n) > 0 or sum(ob + us) <> 0 order by d`, [month]);

export type DayAd = { id: string; date: string; number: number; name: string; by: string; transferred: number | null; net: number; over: number; profit: number | null };
export const dayAds = (q: Q, month: string) => q<DayAd>(`select id, start_date::text as date, number, name, created_by_name as by, transferred, net, over, profit
  from app.ads_v where owner_id is null and to_char(start_date,'YYYY-MM')=$1 order by number desc`, [month]);

export const byAccount = (q: Q, month: string | null) => q<{ name: string; count: number; transferred: number; profit: number; over: number }>(`select
  coalesce(account_name,'من غير حساب') as name, count(*)::int as count, coalesce(sum(transferred),0)::float8 as transferred,
  coalesce(sum(profit),0)::float8 as profit, coalesce(sum(over),0)::float8 as over
  from app.ads_v where owner_id is null and ${inMonth('start_date')} group by 1 order by 3 desc`, [month]);

export const accounts = (q: Q) => q<{ id: string; name: string; active: boolean; ours: boolean }>('select id, name, active, ours from app.ad_accounts order by name');
export const admins = (q: Q) => q<{ id: string; name: string }>(`select id, name from app.members where role='admin' and active order by created_at`);

export type Entry = Record<string, any> & { id: string; name: string; date: string };
export const entries = (q: Q, kind: 'ours' | 'obligations' | 'savings' | 'private', month: string | null) => q<Entry>({
  ours: `select id, name, date::text as date, spend::float8 as amount, campaign_name,
    (select sum(c.spend)::float8 from app.campaigns c where c.key = t.campaign_key and c.link = 'ours') as sheet_spend, exists (select 1 from app.campaigns c where c.our_ad_id=t.id) as linked, campaign_id is not null as auto from app.our_ads t`,
  obligations: `select id, name, date::text as date, amount::float8 as amount, category from app.obligations t`,
  savings: `select id, person as name, date::text as date, amount::float8 as amount from app.savings t`,
  private: `select id, name, date::text as date, ends_on::text as ends_on, nullif(ends_on - date, 0) as days, net::float8 as net, transferred::float8 as transferred, spent::float8 as spent,
    (select f.id from app.files f where f.private_entry_id=t.id order by created_at desc limit 1) as shot from app.private_entries t`,
}[kind] + ` where ${inMonth('date')} order by date desc, created_at desc`, [month]);

export type PendingNote = { id: string; body: string; at: string; by: string; ad_id: string; ad_name: string; number: number | null; reviewed_by: string[] };
/** الملاحظات اللي الشريك ده لسه مراجعهاش بنفسه. اللي كتبها هو مش محتاج يراجعها */
export const pendingNotes = (q: Q) => q<PendingNote>(`select n.id, n.body, to_char(n.at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') as at, app.member_name(n.created_by) as by,
  v.id as ad_id, v.name as ad_name, v.number, coalesce((select json_agg(app.member_name(r.member_id)) from app.note_reviews r where r.note_id = n.id), '[]') as reviewed_by
  from app.ad_notes n join app.ads_v v on v.id = n.ad_id
  where n.created_by <> app.me() and not exists (select 1 from app.note_reviews r where r.note_id = n.id and r.member_id = app.me()) order by n.at desc limit 100`);

/** البرايفت: اللي الشريك كتبه بنفسه + إعلاناته اللي الموظفين سجلوها */
export async function privateEntries(q: Q, month: string | null): Promise<Entry[]> {
  const ads = await q<Entry>(`select id, name, start_date::text as date, net, null as transferred, null as spent, id as ad_id, number, true as auto, created_by_name as by, spend,
    (select f.id from app.files f where f.ad_id = v.id and f.kind = 'activation' order by created_at desc limit 1) as shot
    from app.ads_v v where owner_id = app.me() and ${inMonth('start_date')} order by start_date desc, created_at desc`, [month]);
  return [...(await entries(q, 'private', month)), ...ads].sort((a, b) => b.date.localeCompare(a.date));
}
/** الباقي على ضبع من كل الشهور: الصافي ناقص التحويلات */
export const privateLeft = async (q: Q) => (await q<{ v: number }>(`select (coalesce((select sum(net) from app.ads_v where owner_id = app.me()), 0)
  + coalesce(sum(net), 0) - coalesce(sum(transferred), 0))::float8 as v from app.private_entries`))[0].v;

export type SpendAd = { id: string; name: string; number: number | null; account: string | null; net: number; spend: number | null; unpaid: boolean; running: boolean; hours_left: number | null };
export async function spendBoard(q: Q) {
  const ads = await q<SpendAd>(`select v.id, v.name, v.number, v.account_name as account, v.net, v.spend, v.transferred is null and v.owner_id is null as unpaid,
      coalesce(c.running, false) as running,
      case when c.rate > 0 and v.spend < v.net then ((v.net - v.spend) / c.rate)::float8 end as hours_left
    from app.ads_v v left join lateral (select bool_or(running) as running,
      sum(case when running and prev_at is not null and updated_at > prev_at
        then (spend - prev_spend) / (extract(epoch from updated_at - prev_at) / 3600) end)::float8 as rate
      from app.campaigns where ad_id = v.id) c on true
    where c.running or (v.status = 'active' and v.transferred is null and v.owner_id is null)
    order by v.spend / v.net desc nulls last`);
  const close = ads.filter((a) => a.running && a.spend != null && a.spend >= a.net);
  const near = ads.filter((a) => !close.includes(a) && a.spend != null && (a.spend >= a.net * 0.9 || (a.hours_left != null && a.hours_left <= 2)));
  const unpaid = ads.filter((a) => a.unpaid && !close.includes(a) && !near.includes(a));
  const loose = await q<Loose>(`select c.id, c.name, a.name as account, c.spend::float8 as spend,
      coalesce(c.phone_fix, c.phone) as phone, c.phone_fix is not null as fixed
    from app.campaigns c join app.ad_accounts a on a.id=c.ad_account_id where c.link is null and c.running order by c.spend desc limit 100`);
  const uploads = await q<{ id: string; name: string; at: string | null; data_until: string | null; source: string | null; spent_since: number | null }>(`select a.id, a.name,
    to_char(u.at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS"Z"') as at, u.data_until::text as data_until, u.source, u.spent_since::float8 as spent_since
    from app.ad_accounts a left join lateral (select * from app.sheet_uploads where ad_account_id=a.id order by at desc limit 1) u on true
    where a.active and not a.ours order by a.name`);
  return { close, near, unpaid, loose, uploads, over: close.reduce((s, a) => s + a.spend! - a.net, 0),
    since: uploads.reduce((s, u) => s + (u.spent_since ?? 0), 0) };
}

export type Loose = { id: string; name: string; account: string; spend: number; phone: string | null; fixed: boolean };
/** حسابات العملاء اللي ينفع يترفع عليها شيت. حساب إعلاناتنا بيترفع من صفحته */
export const sheetAccounts = (q: Q) => q<{ id: string; name: string }>('select id, name from app.ad_accounts where active and not ours order by name');
export type OpenCampaign = { id: string; name: string; ad_account_id: string; account: string; phone: string; spend: number; results: number | null; result_type: string | null };
/** حملات شغالة عليها رقم عميل ولسه ملهاش إعلان */
export const openCampaigns = (q: Q) => q<OpenCampaign>('select * from app.open_campaigns()');
export type WatchAd = { id: string; number: number | null; name: string; account: string | null; phone: string | null; post_url: string | null; start_date: string | null;
  days: number | null; remaining: number | null; running: boolean | null; spend: number | null; results: Ad['results']; updated_at: string | null };
/** للمشاهد: الشغال ونتايجه بس */
export const watchAds = (q: Q) => q<WatchAd>(`select id, number, name, account, phone, post_url, start_date::text as start_date, days, remaining, running, spend, results,
  to_char(updated_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') as updated_at from app.watch_ads()`);
/** للموظف: الحملات اللي متسجلتش وأرقامها، من غير الصرف */
export const loosePhones = (q: Q) => q<Omit<Loose, 'spend'>>('select * from app.loose_campaigns()');
/** حملة واحدة لسه متسجلتش، عشان نملا بيها فورم الإعلان */
export const looseCampaign = async (q: Q, id: string) => (await q<{ id: string; name: string; phone: string | null; ad_account_id: string }>(
  'select id, name, coalesce(phone_fix, phone) as phone, ad_account_id from app.campaigns where id = $1 and link is null', [id]))[0];

export const adOptions = (q: Q) => q<{ id: string; label: string }>(`select id, concat_ws(' · ', number, name) as label from app.ads_v
  order by status='done', number desc nulls last, created_at desc limit 300`);
