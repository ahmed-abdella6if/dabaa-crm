// ربط الحملة بإعلانها، بالترتيب: الكابشن، رقم التليفون، رقم التفعيلة، اسم الحملة
import { latinDigits, nameBase, normalize, phoneIn } from './text.ts';

export type AdLite = {
  id: string; number: number | null; name: string; caption: string | null; client_phone: string | null;
  ad_account_id: string | null; done: boolean;
  /** آخر يوم للإعلان: وقف أو أيامه خلصت */
  ended?: string | null;
};
/** seen = أول يوم الحملة ظهرت فيه */
export type CampaignLite = { name: string; ad_account_id: string; phone?: string | null; running?: boolean; seen?: string | null };

export const POST_PREFIX = /^\s*(?:instagram post|facebook post|post|منشور(?: على)?(?: instagram| انستجرام| فيسبوك)?)\s*:\s*/i;

const only = (list: AdLite[]) => (list.length === 1 ? list[0].id : null);
/** واحد بس، ولو محتار يسيبها للأدمن يختار. الإعلان المقفول مبياخدش حملة لسه شغالة أبدًا */
function pick(list: AdLite[], running = true): string | null {
  const live = list.filter((a) => !a.done);
  return live.length ? only(live) : running ? null : only(list);
}
/** الرقم لوحده مش دليل كفاية: لازم الحملة شغالة، وظهرت والإعلان لسه مخلصش. غير كده تبقى حملة تانية لنفس العميل */
function pickPhone(list: AdLite[], c: CampaignLite): string | null {
  if (c.running === false) return null;
  const open = list.filter((a) => !a.done && !(c.seen && a.ended && c.seen > a.ended));
  // جدّد في نفس يوم ما القديم خلص: الجديد أولى
  return only(open) ?? (c.seen ? only(open.filter((a) => !a.ended || a.ended > c.seen!)) : null);
}

export function matchCampaign(campaign: CampaignLite, all: AdLite[]): string | null {
  const ads = all.filter((a) => !a.ad_account_id || a.ad_account_id === campaign.ad_account_id);
  const isPost = POST_PREFIX.test(campaign.name);

  const text = normalize(campaign.name.replace(POST_PREFIX, ''));
  if (isPost || text.length >= 15) {
    const hit = pick(ads.filter((a) => {
      const cap = normalize(a.caption);
      if (!cap || !text) return false;
      if (cap === text) return true;
      // ميتا بتقص الكابشن الطويل
      return Math.min(cap.length, text.length) >= 8 && (cap.startsWith(text) || text.startsWith(cap));
    }), campaign.running);
    if (hit) return hit;
  }

  // الرقم المتصلح من الموقع أولى من اللي في الاسم
  const phone = campaign.phone ?? phoneIn(campaign.name);
  if (phone) {
    const hit = pickPhone(ads.filter((a) => a.client_phone === phone), campaign);
    if (hit) return hit;
  }

  const n = latinDigits(campaign.name).match(/^\s*#?\s*(\d{1,6})(?=\s|[-_:|]|$)/);
  // الرقم بيكتبه الفريق وممكن يبقى صغير: حملة قديمة واقفة اسمها "3" متتربطش بتفعيلة 3
  if (n && campaign.running !== false) {
    const hit = pick(ads.filter((a) => a.number === Number(n[1])));
    if (hit) return hit;
  }

  const name = normalize(campaign.name);
  return name ? pick(ads.filter((a) => normalize(a.name) === name), campaign.running) : null;
}

/** الحملة دي بالكابشن أو الاسم ده، من غير ما نبص على الرقم */
export function sameText(c: { name: string; ad_account_id: string }, t: { name: string; caption: string | null }): boolean {
  const b = nameBase(c.name);
  return (!!b && b === nameBase(t.name)) ||
    matchCampaign({ ...c, phone: null }, [{ id: 'x', number: -1, name: t.name, caption: t.caption, client_phone: null, ad_account_id: null, done: false }]) === 'x';
}
