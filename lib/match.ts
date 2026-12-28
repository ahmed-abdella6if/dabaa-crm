// ربط الحملة بإعلانها، بالترتيب: الكابشن، رقم التليفون، رقم التفعيلة، اسم الحملة
import { latinDigits, nameBase, normalize, phoneIn } from './text.ts';

export type AdLite = {
  id: string; number: number; name: string; caption: string | null; client_phone: string | null;
  ad_account_id: string | null; done: boolean;
};

export const POST_PREFIX = /^\s*(?:instagram post|facebook post|post|منشور(?: على)?(?: instagram| انستجرام| فيسبوك)?)\s*:\s*/i;

/** واحد بس، والشغال أولى من الخالص. لو محتار يسيبها للأدمن يختار */
function pick(list: AdLite[]): string | null {
  const live = list.filter((a) => !a.done);
  const c = live.length ? live : list;
  return c.length === 1 ? c[0].id : null;
}

export function matchCampaign(campaign: { name: string; ad_account_id: string; phone?: string | null }, all: AdLite[]): string | null {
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
    }));
    if (hit) return hit;
  }

  // الرقم المتصلح من الموقع أولى من اللي في الاسم
  const phone = campaign.phone ?? phoneIn(campaign.name);
  if (phone) {
    const hit = pick(ads.filter((a) => a.client_phone === phone));
    if (hit) return hit;
  }

  const n = latinDigits(campaign.name).match(/^\s*#?\s*(\d{1,6})(?=\s|[-_:|]|$)/);
  if (n) {
    const hit = ads.find((a) => a.number === Number(n[1]));
    if (hit) return hit.id;
  }

  const name = normalize(campaign.name);
  return name ? pick(ads.filter((a) => normalize(a.name) === name)) : null;
}

/** الحملة دي بالكابشن أو الاسم ده، من غير ما نبص على الرقم */
export function sameText(c: { name: string; ad_account_id: string }, t: { name: string; caption: string | null }): boolean {
  const b = nameBase(c.name);
  return (!!b && b === nameBase(t.name)) ||
    matchCampaign({ ...c, phone: null }, [{ id: 'x', number: -1, name: t.name, caption: t.caption, client_phone: null, ad_account_id: null, done: false }]) === 'x';
}
