// تسجيل الشيت: بيشتغل بصلاحية النظام بعد ما اللي بينادي يتأكد إنه من الفريق أو كلود
import type { Q } from './db.ts';
import { matchCampaign, sameText, type AdLite } from './match.ts';
import { bookOurs, checkSide } from './ours.ts';
import { SheetError, type Sheet } from './sheet.ts';
import { nameBase as base, phoneIn } from './text.ts';

/** يربط اللي لسه متربطش، ويحدّث "صرف" في كل إعلان مربوط */
export async function autolink(q: Q) {
  const open = await q<{ id: string; name: string; ad_account_id: string; phone: string | null; running: boolean; seen: string }>(
    `select id, name, ad_account_id, coalesce(phone_fix, phone) as phone, running, (created_at at time zone 'Africa/Cairo')::date::text as seen
     from app.campaigns where link is null`);
  // إعلانات اتبدلت: حملة القديم تتحسب على القديم، حتى لو نزلت في الشيت بعد التبديل
  const swaps = await q<{ id: string; ad_id: string; name: string; caption: string | null; account: string | null; now_name: string; now_caption: string | null }>(
    `select s.id, s.ad_id, s.name, s.caption, a.ad_account_id as account, a.name as now_name, a.caption as now_caption
     from app.ad_swaps s join app.ads a on a.id = s.ad_id where a.deleted_at is null order by s.at`);
  const oldOf = (c: { name: string; ad_account_id: string }, ad: string | null) => {
    const hit = swaps.filter((s) => (ad ? s.ad_id === ad : !s.account || s.account === c.ad_account_id)
      && sameText(c, s) && !sameText(c, { name: s.now_name, caption: s.now_caption }));
    return new Set(hit.map((s) => s.ad_id)).size === 1 ? hit[0] : undefined;
  };
  if (open.length) {
    const ads = await q<AdLite>(`select id, number, name, caption, client_phone, ad_account_id, completed_at is not null as done,
        coalesce(stopped_on, start_date + days)::text as ended
      from app.ads where deleted_at is null`);
    const links = open.map((c) => {
      const ad = matchCampaign(c, ads), old = swaps.length ? oldOf(c, ad) : undefined;
      return { id: c.id, ad: ad ?? old?.ad_id ?? null, swap: old?.id ?? null };
    }).filter((l) => l.ad);
    if (links.length)
      await q(`update app.campaigns c set link = 'ad', ad_id = l.ad, swap_id = l.swap
        from jsonb_to_recordset($1::text::jsonb) as l(id uuid, ad uuid, swap uuid) where c.id = l.id`, [JSON.stringify(links)]);
  }
  // حملة مربوطة اختفت من الشيت، وظهرت مكانها على نفس الإعلان واحدة بادئة بنفس أرقامها أو أكتر: دي هي بس اسمها اتغير.
  // الحملة الجديدة فعلًا بتبدأ من أرقام صغيرة، فصرفها بيتجمع عادي.
  await q(`delete from app.campaigns o using app.campaigns n
    where o.link = 'ad' and n.link = 'ad' and o.ad_id = n.ad_id and o.ad_account_id = n.ad_account_id and o.id <> n.id and o.swap_id is null and n.swap_id is null
      and not o.running and n.created_at > o.updated_at and o.result_type is not distinct from n.result_type
      and o.impressions > 0 and n.first_spend >= o.spend and n.first_impressions >= o.impressions`);
  await q(`update app.ad_swaps w set spend = s.spend
    from (select swap_id, sum(spend) as spend from app.campaigns where link = 'ad' and swap_id is not null group by swap_id) s
    where w.id = s.swap_id and s.spend > w.spend`);
  // صرف الإعلان = الحملة الحالية + كل اللي اتبدلوا قبلها
  await q(`update app.ads a set spend = s.spend
    from (select ad_id, sum(spend) as spend, max(at) as at from (
        select ad_id, spend, updated_at as at from app.campaigns where link = 'ad' and swap_id is null
        union all select ad_id, spend, at from app.ad_swaps) x group by ad_id) s
    where a.id = s.ad_id and a.spend is distinct from s.spend
      -- الصرف اللي اتكتب من اسكرين السحب ميرجعش لرقم شيت أقدم
      and (a.completed_at is null or a.spend is null or s.at > a.completed_at)`);
  await q(`update app.our_ads o set spend = s.spend
    from (select our_ad_id, sum(spend) as spend from app.campaigns where link = 'ours' group by our_ad_id) s
    where o.id = s.our_ad_id and o.spend is distinct from s.spend`);
  return open.length;
}

/** الإعلان لسه متسجل دلوقتي، وحملته كانت راحت بالرقم لإعلان تاني لنفس العميل: لو الاسم أو الكابشن بتاعه هو، ترجعله */
export async function claimNew(q: Q, adId: string) {
  const [a] = await q<{ name: string; caption: string | null }>('select name, caption from app.ads where id = $1 and deleted_at is null', [adId]);
  if (!a) return;
  const camps = await q<{ id: string; name: string; ad_account_id: string; ad_id: string; was_name: string; was_caption: string | null }>(
    `select c.id, c.name, c.ad_account_id, c.ad_id, o.name as was_name, o.caption as was_caption
     from app.ads a join app.ads o on o.client_phone = a.client_phone and o.id <> a.id and o.completed_at is null
     join app.campaigns c on c.ad_id = o.id and c.link = 'ad' and c.swap_id is null and (a.ad_account_id is null or a.ad_account_id = c.ad_account_id)
     where a.id = $1`, [adId]);
  for (const c of camps) if (sameText(c, a) && !sameText(c, { name: c.was_name, caption: c.was_caption })) {
    await q('update app.campaigns set ad_id = $2 where id = $1', [c.id, adId]);
    await q(`update app.ads set spend = null where id = $1 and not exists (select 1 from app.campaigns where ad_id = $1)
      and not exists (select 1 from app.ad_swaps where ad_id = $1)`, [c.ad_id]);
  }
}

type Old = { id: string; key: string; name: string; meta_id: string | null; running: boolean; spend: number; link: string | null; swap_id: string | null; recent: boolean };

/** لو حد زوّد أو صلّح رقم في اسم الحملة على ميتا، نفضل عارفين إنها هي هي */
async function followRenames(q: Q, sheet: Sheet, accountId: string, old: Map<string, Old>) {
  const now = new Set(sheet.rows.map((r) => r.key));
  const gone = [...old.values()].filter((c) => !now.has(c.key)), fresh = sheet.rows.filter((r) => !old.has(r.key));
  for (const r of fresh) {
    let was = r.meta_id ? gone.find((c) => c.meta_id === r.meta_id) : undefined;
    if (!was) {
      const b = base(r.name);
      const c = gone.filter((g) => b && g.running && !g.swap_id && base(g.name) === b && r.spend >= g.spend - 1 && !(g.meta_id && r.meta_id));
      if (c.length === 1 && fresh.filter((f) => base(f.name) === b).length === 1) was = c[0];
    }
    if (!was) continue;
    await q('update app.campaigns set key = $2, name = $3 where id = $1', [was.id, r.key, r.name]);
    gone.splice(gone.indexOf(was), 1);
    old.delete(was.key);
    old.set(r.key, { ...was, key: r.key });
  }
}

export async function ingest(q: Q, sheet: Sheet, accountId: string, source: 'site' | 'claude', by: string | null) {
  // رفعتين مع بعض على نفس الحساب يستنوا بعض
  const [{ ours }] = await q<{ ours: boolean }>('select ours from app.ad_accounts where id = $1 for update', [accountId]);
  await checkSide(q, sheet, ours);
  const old = new Map((await q<Old>(`select id, key, name, meta_id, running, spend::float8 as spend, link, swap_id,
      updated_at > now() - interval '3 days' as recent from app.campaigns where ad_account_id = $1`, [accountId])).map((c) => [c.key, c]));
  await followRenames(q, sheet, accountId, old);
  const seen = sheet.rows.filter((r) => old.has(r.key));
  if (!seen.length && [...old.values()].filter((c) => c.running && c.recent).length >= 3)
    throw new SheetError('الشيت ده مفيهوش ولا حملة من اللي على الحساب الإعلاني ده. اتأكد إنك مختار الحساب الصح.');
  const known = sheet.rows.filter((r) => (old.get(r.key)?.spend ?? 0) > 1);
  const fell = known.filter((r) => r.spend < old.get(r.key)!.spend - 1);
  if (fell.length && fell.length * 2 >= known.length)
    throw new SheetError('الصرف في الشيت ده أقل من اللي متسجل. اتأكد إن المدة Maximum وإنك مختار الحساب الإعلاني الصح.');

  const since = old.size === 0 ? 0 : sheet.rows.reduce((s, r) => {
    const o = old.get(r.key);
    return o?.link === 'private' ? s : s + Math.max(0, r.spend - (o?.spend ?? 0));
  }, 0);

  await q(`insert into app.campaigns as c (ad_account_id, key, name, running, spend, results, result_type, reach, impressions,
      phone, meta_id, first_spend, first_impressions, budget, budget_type, starts_on, ends_on)
    select $1::uuid, r.key, r.name, r.running, r.spend, r.results, r.result_type, r.reach, r.impressions, r.phone, r.meta_id, r.spend, r.impressions,
      r.budget, r.budget_type, r.starts_on, r.ends_on
    from jsonb_to_recordset($2::text::jsonb) as r(key text, name text, running boolean, spend numeric, results numeric,
      result_type text, reach bigint, impressions bigint, phone text, meta_id text,
      budget numeric, budget_type text, starts_on date, ends_on date)
    on conflict (ad_account_id, key) do update set name = excluded.name, running = excluded.running,
      prev_spend = c.spend, prev_at = c.updated_at, spend = excluded.spend, results = excluded.results,
      result_type = excluded.result_type, reach = excluded.reach, impressions = excluded.impressions, updated_at = now(),
      budget = excluded.budget, budget_type = excluded.budget_type, starts_on = excluded.starts_on, ends_on = excluded.ends_on,
      meta_id = excluded.meta_id, phone = excluded.phone,
      -- لو الرقم اتغير في ميتا نفسها، التصليح القديم ملوش لازمة
      phone_fix = case when c.phone is distinct from excluded.phone then null else c.phone_fix end`,
  [accountId, JSON.stringify(sheet.rows.map((r) => ({
    ...r, phone: phoneIn(r.name), reach: r.reach == null ? null : Math.round(r.reach), impressions: r.impressions == null ? null : Math.round(r.impressions) })))]);
  // اللي مش في الشيت مبقاش شغال (الشيت بينزل بالحملات الشغالة)
  await q(`update app.campaigns set running = false where ad_account_id = $1 and running
    and key not in (select jsonb_array_elements_text($2::text::jsonb))`, [accountId, JSON.stringify(sheet.rows.map((r) => r.key))]);
  if (ours) await bookOurs(q, accountId, old.size === 0, sheet.dataUntil);
  await autolink(q);
  await q(`insert into app.sheet_uploads (ad_account_id, source, uploaded_by, data_until, campaigns, spent_since)
    values ($1, $2, $3, $4, $5, $6)`, [accountId, source, by, sheet.dataUntil, sheet.rows.length, since]);

  const [s] = await q<{ matched: number; unmatched: number; no_phone: number; to_close: number }>(`select
      count(*) filter (where c.link = 'ad')::int as matched,
      count(*) filter (where c.link is null and c.running)::int as unmatched,
      count(*) filter (where c.link is null and c.running and coalesce(c.phone_fix, c.phone) is null)::int as no_phone,
      count(*) filter (where c.link = 'ad' and c.running and a.spend >= a.net)::int as to_close
    from app.campaigns c left join app.ads a on a.id = c.ad_id where c.ad_account_id = $1`, [accountId]);
  return { campaigns: sheet.rows.length, dataUntil: sheet.dataUntil, ...s };
}
