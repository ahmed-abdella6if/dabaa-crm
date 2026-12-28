// تبديل الإعلان: نفس العميل ونفس المحول والصافي، بس الإعلان نفسه اتغير
import type { Q } from './db.ts';
import { sameText } from './match.ts';
import { nameBase } from './text.ts';

export type SwapInput = { spend: number; name: string; caption: string | null; url: string | null; days: number };

/** بصلاحية الموظف نفسه. بيرجع رسالة غلط لو مينفعش */
export async function swapAd(q: Q, id: string, s: SwapInput): Promise<string | null> {
  const [a] = await q<{ name: string; done: boolean; passed: number }>(`select name, completed_at is not null as done,
    greatest(0, app.today() - start_date)::int as passed from app.ads where id = $1 and deleted_at is null`, [id]);
  if (!a) return 'الإعلان ده مش موجود.';
  if (a.done) return 'الإعلان ده خلص. سجّل إعلان جديد.';
  if (nameBase(a.name) === nameBase(s.name)) return 'اسم الحملة الجديدة لازم يختلف عن القديمة، عشان الشيت يفرّق بينهم. ممكن تزوّد عليه رقم 2.';
  if (a.passed + s.days > 365) return 'عدد الأيام كبير.';
  // التعديل الأول: لو مش بتاعه، الداتابيز مش هترجع حاجة ومش هيتسجل تبديل
  const [old] = await q<{ id: string }>(`with o as (select * from app.ads where id = $1),
      u as (update app.ads set name = $2, caption = $3, post_url = $4, days = $5, stopped_on = null where id = $1 and completed_at is null returning id)
    insert into app.ad_swaps (ad_id, spend, name, caption, post_url, days, stopped_on, prev_spend)
    select u.id, $6::numeric, o.name, o.caption, o.post_url, o.days, o.stopped_on, o.spend from u join o on o.id = u.id returning id`,
  [id, s.name, s.caption, s.url, a.passed + s.days, s.spend]);
  return old ? null : 'مش مسموحلك تبدّل الإعلان ده.';
}

/** بصلاحية النظام، بعد التبديل على طول: الحملات المربوطة وقتها بتاعة القديم، إلا لو اسمها اسم الجديد */
export async function claimOld(q: Q, adId: string) {
  const [s] = await q<{ id: string; name: string; caption: string | null }>(`select s.id, a.name, a.caption from app.ad_swaps s
    join app.ads a on a.id = s.ad_id where s.ad_id = $1 order by s.at desc limit 1`, [adId]);
  if (!s) return;
  const camps = await q<{ id: string; name: string; ad_account_id: string }>(
    `select id, name, ad_account_id from app.campaigns where ad_id = $1 and link = 'ad' and swap_id is null`, [adId]);
  for (const c of camps) if (!sameText(c, s)) await q('update app.campaigns set swap_id = $2 where id = $1', [c.id, s.id]);
}

/** يرجّع آخر تبديل لو اتعمل بالغلط */
export async function undoSwap(q: Q, swapId: string): Promise<boolean> {
  const r = await q(`update app.ads a set name = s.name, caption = s.caption, post_url = s.post_url, days = s.days, stopped_on = s.stopped_on, spend = s.prev_spend
    from app.ad_swaps s where s.id = $1 and a.id = s.ad_id and a.completed_at is null and a.deleted_at is null
      and not exists (select 1 from app.ad_swaps n where n.ad_id = s.ad_id and n.at > s.at) returning a.id`, [swapId]);
  if (r.length) await q('delete from app.ad_swaps where id = $1', [swapId]);
  return r.length > 0;
}
