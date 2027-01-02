// التعديلات نفسها، سواء جاية من الموقع أو من كلود. كلها بصلاحية اللي بيعدّل
import type { Q } from './db.ts';
import { SheetError } from './sheet.ts';
import { normalize, normalizePhone, parseAmount } from './text.ts';

export type Who = { id: string; role: 'admin' | 'staff'; private_kind: 'net' | 'balance' };
export type State = { error?: string; ok?: string; id?: string };
export const str = (f: FormData, k: string) => String(f.get(k) ?? '').trim();
const isDate = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s));
export const isId = (s: string) => /^[0-9a-f-]{36}$/i.test(s);
export const MAX = 9_999_999;
/** undefined = لينك مش مظبوط */
export const link = (s: string) => { if (!s) return null; const u = /^https?:\/\//i.test(s) ? s : `https://${s}`; return s.length <= 1000 && !/\s/.test(s) && URL.canParse(u) && u.includes('.') ? u.replace(/^https?/i, (p) => p.toLowerCase()) : undefined; };


/** بصلاحية اللي بيحفظ. اللي بينادي يعمل claimNew و autolink بعدها. checkOnly = يراجع البيانات بس */
export async function writeAd(q: Q, me: Who, f: FormData, checkOnly = false): Promise<State> {
  const id = str(f, 'id');
  const name = str(f, 'name').slice(0, 200), type = str(f, 'client_type'), start = str(f, 'start_date'), acc = str(f, 'ad_account_id');
  const phoneRaw = str(f, 'client_phone'), phone = normalizePhone(phoneRaw);
  const trRaw = str(f, 'transferred'), transferred = parseAmount(trRaw);
  const kind = ({ dab3: 'net', khaled: 'balance' } as Record<string, 'net' | 'balance'>)[str(f, 'for')] ?? null; // تبع ضبع أو خالد: صافي بس، من غير محول
  const line = ['main', 'menna'].includes(str(f, 'for')) ? str(f, 'for') : null; // إعلان عميل، وجه على أنهي رقم
  const numRaw = kind ? '' : str(f, 'activation').replace(/^#/, ''), number = parseAmount(numRaw); // رقم التفعيلة للعملاء بس. التعديل من غيره بيسيبه زي ما هو
  const net = parseAmount(str(f, 'net')), days = parseAmount(str(f, 'days'));
  if (id && kind && (me.role === 'staff' || (kind === 'balance' && me.private_kind === 'net')) && !(await q('select 1 from app.ads where id::text = $1 and created_by = $2', [id, me.id])).length)
    return { error: 'اللي سجل الإعلان بس يقدر يخليه تبع ضبع أو خالد.' };
  if (!id && !kind && !line) return { error: 'اختار الإعلان ده لمين.' };
  // إعلان كان برايفت وبقى لعميل: لسه ملوش رقم
  const bare = !!id && !kind && !numRaw && (await q('select 1 from app.ads where id::text = $1 and number is null', [id])).length > 0;
  if (!kind && (!id || f.has('activation') || bare)) {
    if (!numRaw) return { error: 'اكتب رقم التفعيلة.' };
    if (number == null || !Number.isInteger(number) || number < 1 || number > 999_999) return { error: 'رقم التفعيلة لازم يكون أرقام بس، من 1 لـ 999999.' };
  }
  if (!name) return { error: 'اكتب اسم الحملة.' };
  if (!phone) return { error: phoneRaw ? 'رقم التليفون مش مظبوط.' : 'اكتب رقم تليفون العميل.' };
  if (type !== 'new' && type !== 'old') return { error: 'اختار عميل جديد ولا قديم.' };
  // ضبع بيعمل لخالد إعلانات، والعكس لأ
  if (kind === 'net' && me.role === 'admin' && me.private_kind !== 'net') return { error: 'الإعلان ده يسجله موظف أو صاحبه نفسه.' };
  if (!kind && (transferred == null || transferred <= 0 || transferred > MAX)) return { error: 'اكتب العميل محول كام.' };
  if (net == null || net <= 0 || net > MAX) return { error: 'اكتب الصافي.' };
  if (days == null || !Number.isInteger(days) || days < 1 || days > 365) return { error: 'عدد الأيام لازم يكون من 1 لـ 365.' };
  if (!isDate(start)) return { error: 'اختار تاريخ البداية.' };
  if (!isId(acc)) return { error: 'اختار الحساب الإعلاني.' };
  const vals = [name, phone, str(f, 'caption').slice(0, 5000) || null, type, kind ? null : transferred, net, days, start, acc];
  // التعديل مبيبعتش لينك: بيتضاف لوحده من زرار إضافة لينك
  const keep = !!id && !f.has('post_url');
  if (keep && isId(id) && !(await q('select 1 from app.ads where id = $1 and post_url is not null', [id])).length) return { error: 'ضيف لينك البوست الأول.' };
  const url = keep ? null : link(str(f, 'post_url'));
  if (!keep && url === null) return { error: 'حط لينك البوست.' };
  if (url === undefined) return { error: 'لينك البوست مش مظبوط. انسخه من فيسبوك أو انستجرام.' };
  if (number != null && (await q<{ taken: boolean }>('select app.number_taken($1, $2) as taken', [number, isId(id) ? id : null]))[0].taken)
    return { error: `رقم التفعيلة ${number} متسجل لإعلان تاني. راجع الرقم.` };

  if (checkOnly) return {};
  const rows = await (id
    ? q<{ id: string }>(`update app.ads set name=$1, client_phone=$2, caption=$3, client_type=$4, transferred=$5, net=$6, start_date=$8,
          ad_account_id=$9, stopped_on = case when $11::boolean then coalesce(stopped_on, app.today()) end,
          completed_at = case when days <> $7 and not $11::boolean and $8::date + $7::int > app.today() then null else completed_at end,
          post_url=coalesce($12, post_url), days=$7, owner_id = app.partner($13),
          line = case when $13::text is null then coalesce($14, line) end, number = case when $13::text is null then coalesce($15, number) end where id=$10 and deleted_at is null returning id`, [...vals, id, f.get('stopped') === 'on', url, kind, line, number])
    : q<{ id: string }>(`insert into app.ads (name, client_phone, caption, client_type, transferred, net, days, start_date, ad_account_id, post_url, owner_id, line, number)
          values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10, app.partner($11), $12, $13) returning id`, [...vals, url, kind, line, number]));
  if (!rows.length) return { error: 'مش مسموحلك تعدل الإعلان ده.' };
  if (!id && str(f, 'note')) await writeNote(q, rows[0].id, str(f, 'note').slice(0, 1000));
  const camp = str(f, 'campaign');
  if (!id && isId(camp)) await q('select app.take_campaign($1, $2)', [camp, rows[0].id]);
  return { id: rows[0].id };
}

export async function writeNote(q: Q, adId: string, raw: string): Promise<State> {
  const body = raw.trim();
  if (!body) return { error: 'اكتب الملاحظة.' };
  if (body.length > 1000) return { error: 'الملاحظة طويلة. اختصرها شوية.' };
  if (!isId(adId) || !(await q('select 1 from app.ads where id = $1 and deleted_at is null', [adId])).length) return { error: 'الإعلان ده مش موجود.' };
  const [r] = await q<{ id: string }>('insert into app.ad_notes (ad_id, body) values ($1, $2) returning id', [adId, body]);
  return { id: r.id };
}

export async function writeLink(q: Q, id: string, raw: string): Promise<State> {
  const url = link(raw.trim());
  if (!isId(id)) return { error: 'الإعلان ده مش موجود.' };
  if (url === null) return { error: 'حط لينك البوست.' };
  if (url === undefined) return { error: 'لينك البوست مش مظبوط. انسخه من فيسبوك أو انستجرام.' };
  const [a] = await q<{ post_url: string | null }>('select post_url from app.ads where id = $1 and deleted_at is null', [id]);
  if (a?.post_url === url) return { error: 'اللينك ده هو الحالي أصلًا.' };
  const r = await q('update app.ads set post_url = $2 where id = $1 and deleted_at is null returning id', [id, url]);
  if (!r.length) return { error: 'مش مسموحلك تعدل الإعلان ده.' };
  return { ok: 'اللينك الجديد بقى هو الحالي.' };
}

/** target = id الإعلان أو ours أو private. وبعدها autolink */
export async function moveCampaign(q: Q, me: Who, id: string, target: string) {
  const [c] = await q<{ name: string; ad_id: string | null; our_ad_id: string | null }>(
    'select name, ad_id, our_ad_id from app.campaigns where id=$1', [id]);
  if (!c) return;
  const set = (link: string, ad: string | null, our: string | null, owner: string | null) =>
    q('update app.campaigns set link=$2, ad_id=$3, our_ad_id=$4, private_owner=$5, swap_id=null where id=$1', [id, link, ad, our, owner]);
  if (target === 'ours') {
    const [o] = await q<{ id: string }>('insert into app.our_ads (name) values ($1) returning id', [c.name]);
    await set('ours', null, o.id, null);
  } else if (target === 'private') await set('private', null, null, me.id);
  else if (isId(target)) await set('ad', target, null, null);
  else return;
  // الإعلان اللي اتفك منه: صرفه ميفضلش متعلق
  if (c.ad_id && c.ad_id !== target)
    await q(`update app.ads set spend=null where id=$1 and completed_at is null
      and not exists (select 1 from app.campaigns where ad_id=$1)`, [c.ad_id]);
  if (c.our_ad_id) await q('delete from app.our_ads where id=$1 and not exists (select 1 from app.campaigns where our_ad_id=$1)', [c.our_ad_id]);
}

const need = (v: number | null, what: string) => { if (v == null || v <= 0 || v > MAX) throw new SheetError(`اكتب ${what}.`); return v; };
const opt = (f: FormData, k: string, what: string) => {
  const s = str(f, k); if (!s) return null;
  const v = parseAmount(s); if (v == null || v < 0 || v > MAX) throw new SheetError(`${what} لازم يكون رقم.`); return v;
};

/** بيرمي SheetError لو رقم ناقص */
export async function writeEntry(q: Q, me: Who, f: FormData): Promise<State> {
  const kind = str(f, 'kind'), id = str(f, 'id') || null, date = str(f, 'date');
  const moved = kind === 'private' && me.private_kind === 'net' && f.has('transferred'); // تحويل من صافي ضبع
  const name = str(f, 'name').slice(0, 200) || (moved ? 'تحويل' : '');
  if (!name) return { error: 'اكتب الاسم.' };
  if (!isDate(date)) return { error: 'اختار التاريخ.' };
  // عدد أيام إعلان ضبع، وبيتحفظ كتاريخ انتهاء. فاضي = إعلان مستمر. لو متبعتش يفضل زي ما هو
  const daysRaw = str(f, 'days'), days = parseAmount(daysRaw);
  if (daysRaw && (days == null || !Number.isInteger(days) || days < 1 || days > 365)) return { error: 'عدد الأيام لازم يكون من 1 لـ 365.' };
  const ends = days && new Date(Date.parse(date) + days * 86_400_000).toISOString().slice(0, 10);
  const camp = str(f, 'campaign_name').slice(0, 300);
  if (kind === 'ours' && !camp && (!id || f.has('campaign_name'))) return { error: 'اكتب اسم الحملة.' };
  const save = async (q: Q, table: string, cols: Record<string, unknown>) => {
    const k = Object.keys(cols), v = Object.values(cols);
    const r = id
      ? await q<{ id: string }>(`update app.${table} set ${k.map((c, i) => `${c}=$${i + 1}`).join(', ')} where id=$${k.length + 1}${table === 'our_ads' ? ' and campaign_id is null' : ''} returning id`, [...v, id])
      : await q<{ id: string }>(`insert into app.${table} (${k.join(', ')}) values (${k.map((_, i) => `$${i + 1}`).join(', ')}) returning id`, v);
    return r[0]?.id;
  };
  const newId = await (() => {
    if (kind === 'ours') return save(q, 'our_ads', { name, date, ...(camp && { campaign_name: camp, campaign_key: normalize(camp) || camp }),
      ...(f.has('amount') && { spend: need(parseAmount(str(f, 'amount')), 'دفعنا كود فوري بكام') }) });
    if (kind === 'savings') return save(q, 'savings', { person: name, date, amount: need(parseAmount(str(f, 'amount')), 'المبلغ') });
    if (kind === 'obligations') {
      const category = ['salary', 'rent', 'bills', 'other'].includes(str(f, 'category')) ? str(f, 'category') : 'other';
      return save(q, 'obligations', { name, date, category, amount: need(parseAmount(str(f, 'amount')), 'المبلغ') });
    }
    if (kind === 'private') return save(q, 'private_entries', moved
      ? { name, date, net: null, transferred: need(parseAmount(str(f, 'transferred')), 'حوّلت كام') }
      : me.private_kind === 'net' ? { name, date, net: str(f, 'net') ? need(parseAmount(str(f, 'net')), 'الصافي رقم أكبر من صفر، أو سيبه فاضي') : null, ...(f.has('days') && { ends_on: ends || null }) }
      : { name, date, transferred: opt(f, 'transferred', 'حول كام'), spent: opt(f, 'spent', 'صرف كام') });
    throw new SheetError('نوع مش معروف.');
  })();
  if (!newId) return { error: 'السطر ده مش موجود.' };
  return { id: newId, ok: 'اتحفظ.' };
}
