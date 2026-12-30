'use server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import * as auth from '@/lib/auth';
import { hashPassword, newToken, sha256 } from '@/lib/crypto';
import { asMember, asSystem, type Q } from '@/lib/db';
import { autolink, ingest, claimNew } from '@/lib/ingest';
import { sheetAccounts } from '@/lib/data';
import { addOursAccount, oursAccounts } from '@/lib/ours';
import { ingestPrivate } from '@/lib/private-sheet';
import { parseFile, SheetError } from '@/lib/sheet';
import { claimOld, swapAd as swap, undoSwap as undo } from '@/lib/swap';
import { normalizePhone, parseAmount } from '@/lib/text';

export type State = { error?: string; ok?: string; id?: string };
const str = (f: FormData, k: string) => String(f.get(k) ?? '').trim();
const isDate = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s));
const isId = (s: string) => /^[0-9a-f-]{36}$/i.test(s);
const done = () => revalidatePath('/app', 'layout');
const MAX = 9_999_999;
/** undefined = لينك مش مظبوط */
const link = (s: string) => { if (!s) return null; const u = /^https?:\/\//i.test(s) ? s : `https://${s}`; return s.length <= 1000 && !/\s/.test(s) && URL.canParse(u) && u.includes('.') ? u.replace(/^https?/i, (p) => p.toLowerCase()) : undefined; };

// ---------- الدخول ----------
export async function loginAdmin(_: State, f: FormData): Promise<State> {
  const error = await auth.loginAdmin(str(f, 'email'), String(f.get('password') ?? ''));
  if (error) return { error };
  redirect('/app');
}
export async function choosePassword(_: State, f: FormData): Promise<State> {
  const next = String(f.get('next') ?? '');
  if (next.length < 10) return { error: 'الباسورد لازم يكون 10 حروف أو أكتر.' };
  if (next !== String(f.get('again') ?? '')) return { error: 'الباسورد مش زي بعضه في الخانتين.' };
  if (!(await auth.setPassword(str(f, 'token'), await hashPassword(next)))) return { error: 'اللينك ده اتستخدم أو وقته خلص. اطلب لينك جديد.' };
  redirect('/app');
}
export async function loginStaff(_: State, f: FormData): Promise<State> {
  const error = await auth.loginStaff(str(f, 'slug'), str(f, 'phone'));
  if (error) return { error };
  redirect('/app');
}
export async function logout() {
  const m = await auth.currentMember();
  await auth.logout();
  redirect(m?.role === 'staff' && m.slug ? `/${m.slug}` : '/login');
}
export async function track(_: unknown, f: FormData) { return auth.clientAds(str(f, 'phone')); }

// ---------- الإعلانات ----------
export async function saveAd(f: FormData): Promise<State> {
  const me = await auth.requireMember();
  const id = str(f, 'id');
  const name = str(f, 'name').slice(0, 200), type = str(f, 'client_type'), start = str(f, 'start_date'), acc = str(f, 'ad_account_id');
  const phoneRaw = str(f, 'client_phone'), phone = normalizePhone(phoneRaw);
  const trRaw = str(f, 'transferred'), transferred = parseAmount(trRaw);
  const net = parseAmount(str(f, 'net')), days = parseAmount(str(f, 'days'));
  if (!name) return { error: 'اكتب اسم الحملة.' };
  if (!phone) return { error: phoneRaw ? 'رقم التليفون مش مظبوط.' : 'اكتب رقم تليفون العميل.' };
  if (type !== 'new' && type !== 'old') return { error: 'اختار عميل جديد ولا قديم.' };
  if (transferred == null || transferred <= 0 || transferred > MAX) return { error: 'اكتب العميل محول كام.' };
  if (net == null || net <= 0 || net > MAX) return { error: 'اكتب الصافي.' };
  if (days == null || !Number.isInteger(days) || days < 1 || days > 365) return { error: 'عدد الأيام لازم يكون من 1 لـ 365.' };
  if (!isDate(start)) return { error: 'اختار تاريخ البداية.' };
  if (!isId(acc)) return { error: 'اختار الحساب الإعلاني.' };
  const vals = [name, phone, str(f, 'caption').slice(0, 5000) || null, type, transferred, net, days, start, acc];
  // التعديل مبيبعتش لينك: بيتضاف لوحده من زرار إضافة لينك
  const keep = !!id && !f.has('post_url');
  if (keep && isId(id) && !(await auth.run((q) => q('select 1 from app.ads where id = $1 and post_url is not null', [id]))).length) return { error: 'ضيف لينك البوست الأول.' };
  const url = keep ? null : link(str(f, 'post_url'));
  if (!keep && url === null) return { error: 'حط لينك البوست.' };
  if (url === undefined) return { error: 'لينك البوست مش مظبوط. انسخه من فيسبوك أو انستجرام.' };

  const rows = await asMember(me.id, (q) => id
    ? q<{ id: string }>(`update app.ads set name=$1, client_phone=$2, caption=$3, client_type=$4, transferred=$5, net=$6, start_date=$8,
          ad_account_id=$9, stopped_on = case when $11::boolean then coalesce(stopped_on, app.today()) end,
          completed_at = case when days <> $7 and not $11::boolean and $8::date + $7::int > app.today() then null else completed_at end,
          post_url=coalesce($12, post_url), days=$7 where id=$10 and deleted_at is null returning id`, [...vals, id, f.get('stopped') === 'on', url])
    : q<{ id: string }>(`insert into app.ads (name, client_phone, caption, client_type, transferred, net, days, start_date, ad_account_id, post_url)
          values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) returning id`, [...vals, url]));
  if (!rows.length) return { error: 'مش مسموحلك تعدل الإعلان ده.' };
  const camp = str(f, 'campaign');
  if (!id && me.role === 'admin' && isId(camp))
    await asMember(me.id, (q) => q(`update app.campaigns set link='ad', ad_id=$2 where id=$1 and link is null`, [camp, rows[0].id]));
  if (!id) await asSystem((q) => claimNew(q, rows[0].id));
  await asSystem(autolink); // ممكن الحملة تكون في الشيت من قبل كده
  done();
  return { id: rows[0].id };
}

/** لينك جديد مكان القديم. القديم بيفضل في السجل، ومفيش حد للعدد */
export async function addLink(id: string, raw: string): Promise<State> {
  await auth.requireMember();
  const url = link(raw.trim());
  if (!isId(id)) return { error: 'الإعلان ده مش موجود.' };
  if (url === null) return { error: 'حط لينك البوست.' };
  if (url === undefined) return { error: 'لينك البوست مش مظبوط. انسخه من فيسبوك أو انستجرام.' };
  const [a] = await auth.run((q) => q<{ post_url: string | null }>('select post_url from app.ads where id = $1 and deleted_at is null', [id]));
  if (a?.post_url === url) return { error: 'اللينك ده هو الحالي أصلًا.' };
  const r = await auth.run((q) => q('update app.ads set post_url = $2 where id = $1 and deleted_at is null returning id', [id, url]));
  if (!r.length) return { error: 'مش مسموحلك تعدل الإعلان ده.' };
  done();
  return { ok: 'اللينك الجديد بقى هو الحالي.' };
}

/** نفس العميل ونفس الفلوس، بإعلان جديد مكان القديم */
export async function swapAd(id: string, f: FormData): Promise<State> {
  const me = await auth.requireMember();
  const name = str(f, 'name').slice(0, 200), spend = parseAmount(str(f, 'spend')), days = parseAmount(str(f, 'days')), url = link(str(f, 'post_url'));
  if (!isId(id)) return { error: 'الإعلان ده مش موجود.' };
  if (spend == null || spend < 0 || spend > MAX) return { error: 'اكتب الإعلان القديم صرف كام.' };
  if (!name) return { error: 'اكتب اسم الحملة الجديدة.' };
  if (url === null) return { error: 'حط لينك البوست الجديد.' };
  if (url === undefined) return { error: 'لينك البوست مش مظبوط. انسخه من فيسبوك أو انستجرام.' };
  if (days == null || !Number.isInteger(days) || days < 1 || days > 365) return { error: 'اكتب الإعلان الجديد هيشتغل كام يوم.' };
  const error = await asMember(me.id, (q) => swap(q, id, { spend, name, caption: str(f, 'caption').slice(0, 5000) || null, url, days }));
  if (error) return { error };
  await asSystem(async (q) => { await claimOld(q, id); await autolink(q); });
  done();
  return { ok: 'الإعلان اتبدّل.' };
}
export async function undoSwap(id: string): Promise<State> {
  const ok = isId(id) && await auth.run((q) => undo(q, id));
  if (!ok) return { error: 'التبديل ده مينفعش يترجع.' };
  await asSystem(autolink);
  done();
  return { ok: 'رجع زي ما كان.' };
}

export async function finishAd(id: string, spendRaw: string): Promise<State> {
  const spend = parseAmount(spendRaw);
  if (spend == null || spend < 0 || spend > MAX) return { error: 'اكتب الإعلان صرف كام.' };
  const r = await auth.run((q) => q(`update app.ads a set spend=$2::numeric + coalesce((select sum(w.spend) from app.ad_swaps w where w.ad_id = a.id), 0), completed_at=coalesce(completed_at, now()) where id=$1 and deleted_at is null
    and exists (select 1 from app.files f where f.ad_id = a.id and f.kind = 'withdrawal') returning id`, [id, spend]));
  if (!r.length) return { error: 'حط اسكرين السحب الأول.' };
  done();
  return { ok: 'الإعلان خلص.' };
}

export async function toggleReview(id: string) {
  await auth.requireAdmin();
  await auth.run(async (q) => {
    const gone = await q('delete from app.ad_reviews where ad_id=$1 and member_id=app.me() returning 1', [id]);
    if (!gone.length) await q('insert into app.ad_reviews (ad_id) values ($1)', [id]);
  });
  done();
}

export async function deleteAd(id: string) {
  await auth.requireAdmin();
  await auth.run(async (q) => {
    await q(`update app.campaigns set link=null, ad_id=null, swap_id=null where ad_id=$1`, [id]);
    await q('update app.ads set deleted_at=now() where id=$1', [id]);
  });
  done();
  redirect('/app');
}

// ---------- الشيت ----------
/** إعلانات الشركة نفسها: حسابها وشيتها من صفحة إعلاناتنا */
export async function addOurs(_: State, f: FormData): Promise<State> {
  await auth.requireAdmin();
  const name = str(f, 'name').slice(0, 100);
  if (!name) return { error: 'اكتب اسم الحساب زي ما هو على ميتا.' };
  const error = await asSystem((q) => addOursAccount(q, name));
  if (error) return { error };
  done();
  return { ok: 'اتضاف. ارفع الشيت بتاعه.' };
}
export async function uploadOursSheet(_: State, f: FormData): Promise<State> {
  const me = await auth.requireAdmin();
  const acc = str(f, 'ad_account_id'), file = f.get('file');
  if (!(await auth.run(oursAccounts)).some((a) => a.id === acc)) return { error: 'اختار الحساب الإعلاني.' };
  if (!(file instanceof File) || !file.size) return { error: 'اختار الملف.' };
  try {
    const sheet = await parseFile(file.name, new Uint8Array(await file.arrayBuffer()));
    const r = await asSystem((q) => ingest(q, sheet, acc, 'site', me.id));
    done();
    return { ok: `اترفع ${r.campaigns} حملة على إعلاناتنا.` };
  } catch (e) {
    if (e instanceof SheetError) return { error: e.message };
    console.error(e);
    return { error: 'معرفناش نقرا الملف. نزّله تاني من Ads Manager وجرب.' };
  }
}
/** أي حد من الفريق يرفع. ingest بيشتغل بصلاحية النظام، والموظف بيرجعله العدد بس من غير الصرف */
export async function uploadSheet(_: State, f: FormData): Promise<State> {
  const me = await auth.requireMember();
  const acc = str(f, 'ad_account_id'), file = f.get('file');
  if (!isId(acc)) return { error: 'اختار الحساب الإعلاني.' };
  if (!(file instanceof File) || !file.size) return { error: 'اختار الملف.' };
  if (!(await auth.run(sheetAccounts)).some((a) => a.id === acc)) return { error: 'الحساب الإعلاني ده مقفول.' };
  try {
    const sheet = await parseFile(file.name, new Uint8Array(await file.arrayBuffer()));
    const r = await asSystem((q) => ingest(q, sheet, acc, 'site', me.id));
    done();
    return { ok: `اترفع ${r.campaigns} حملة، ${r.matched} مربوطين بإعلاناتهم.${r.no_phone ? ` ${r.no_phone} من غير رقم عميل.` : ''}` };
  } catch (e) {
    if (e instanceof SheetError) return { error: e.message };
    console.error(e);
    return { error: 'معرفناش نقرا الملف. نزّله تاني من Ads Manager وجرب.' };
  }
}

/** شيت البرايفت: بصلاحية صاحبه، ومبيدخلش في حملات الشركة ولا حساباتها */
export async function uploadPrivateSheet(_: State, f: FormData): Promise<State> {
  const me = await auth.requireAdmin(), file = f.get('file');
  if (!(file instanceof File) || !file.size) return { error: 'اختار الملف.' };
  try {
    const sheet = await parseFile(file.name, new Uint8Array(await file.arrayBuffer()));
    const n = await asMember(me.id, (q) => ingestPrivate(q, sheet));
    done();
    return { ok: `اترفع ${n} حملة. محدش بيشوفهم غيرك.` };
  } catch (e) {
    if (e instanceof SheetError) return { error: e.message };
    console.error(e);
    return { error: 'معرفناش نقرا الملف. نزّله تاني من Ads Manager وجرب.' };
  }
}
export async function clearPrivateSheet() {
  await auth.requireAdmin();
  await auth.run((q) => q('delete from app.private_campaigns where owner_id = app.me()'));
  done();
}

/** تصليح رقم العميل على الحملة. بيفضل محفوظ مع كل شيت جديد */
export async function fixCampaignPhone(id: string, raw: string): Promise<State> {
  await auth.requireMember();
  const phone = normalizePhone(raw);
  if (!phone) return { error: 'الرقم مش مظبوط. اكتبه كامل، زي 01012345678.' };
  const [r] = isId(id) ? await auth.run((q) => q<{ ok: boolean }>('select app.fix_campaign_phone($1, $2) as ok', [id, phone])) : [];
  if (!r?.ok) return { error: 'الحملة دي اتسجلت أو مبقتش موجودة. حدّث الصفحة.' };
  await asSystem(autolink);
  done();
  return { ok: 'اتحفظ.' };
}

export async function linkCampaign(id: string, target: string): Promise<State> {
  const me = await auth.requireAdmin();
  await asMember(me.id, async (q) => {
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
  });
  await asSystem(autolink);
  done();
  return {};
}

// ---------- إعلاناتنا، الالتزامات، التحويش، البرايفت ----------
const need = (v: number | null, what: string) => { if (v == null || v <= 0 || v > MAX) throw new SheetError(`اكتب ${what}.`); return v; };
const opt = (f: FormData, k: string, what: string) => {
  const s = str(f, k); if (!s) return null;
  const v = parseAmount(s); if (v == null || v < 0 || v > MAX) throw new SheetError(`${what} لازم يكون رقم.`); return v;
};

export async function saveEntry(_: State, f: FormData): Promise<State> {
  const me = await auth.requireAdmin();
  const kind = str(f, 'kind'), id = str(f, 'id') || null, date = str(f, 'date');
  const moved = kind === 'private' && me.private_kind === 'net' && f.has('transferred'); // تحويل من صافي ضبع
  const name = str(f, 'name').slice(0, 200) || (moved ? 'تحويل' : '');
  if (!name) return { error: 'اكتب الاسم.' };
  if (!isDate(date)) return { error: 'اختار التاريخ.' };
  try {
    const save = async (q: Q, table: string, cols: Record<string, unknown>) => {
      const k = Object.keys(cols), v = Object.values(cols);
      const r = id
        ? await q<{ id: string }>(`update app.${table} set ${k.map((c, i) => `${c}=$${i + 1}`).join(', ')} where id=$${k.length + 1}${table === 'our_ads' ? ' and campaign_id is null' : ''} returning id`, [...v, id])
        : await q<{ id: string }>(`insert into app.${table} (${k.join(', ')}) values (${k.map((_, i) => `$${i + 1}`).join(', ')}) returning id`, v);
      return r[0]?.id;
    };
    const newId = await asMember(me.id, (q) => {
      if (kind === 'ours') return save(q, 'our_ads', { name, date, spend: need(parseAmount(str(f, 'amount')), 'صرف كام') });
      if (kind === 'savings') return save(q, 'savings', { person: name, date, amount: need(parseAmount(str(f, 'amount')), 'المبلغ') });
      if (kind === 'obligations') {
        const category = ['salary', 'rent', 'bills', 'other'].includes(str(f, 'category')) ? str(f, 'category') : 'other';
        return save(q, 'obligations', { name, date, category, amount: need(parseAmount(str(f, 'amount')), 'المبلغ') });
      }
      if (kind === 'private') return save(q, 'private_entries', moved
        ? { name, date, net: null, transferred: need(parseAmount(str(f, 'transferred')), 'حوّلت كام') }
        : me.private_kind === 'net' ? { name, date, net: need(parseAmount(str(f, 'net')), 'الصافي') }
        : { name, date, transferred: opt(f, 'transferred', 'حول كام'), spent: opt(f, 'spent', 'صرف كام') });
      throw new SheetError('نوع مش معروف.');
    });
    if (!newId) return { error: 'السطر ده مش موجود.' };
    done();
    return { id: newId, ok: 'اتحفظ.' };
  } catch (e) {
    if (e instanceof SheetError) return { error: e.message };
    throw e;
  }
}

export async function deleteEntry(kind: string, id: string) {
  await auth.requireAdmin();
  const table = ({ ours: 'our_ads', savings: 'savings', obligations: 'obligations', private: 'private_entries' } as Record<string, string>)[kind];
  if (table) await auth.run((q) => q(`delete from app.${table} where id=$1${table === 'our_ads' ? ' and campaign_id is null' : ''}`, [id]));
  done();
}

// ---------- الفريق ----------
const RESERVED = ['app', 'api', 'login', 'setup', 'admin', 'icon', 'track', 'www'];
export async function saveStaff(_: State, f: FormData): Promise<State> {
  await auth.requireAdmin();
  const id = str(f, 'id'), name = str(f, 'name').slice(0, 60), slug = str(f, 'slug').toLowerCase(), phone = normalizePhone(str(f, 'phone'));
  if (!name) return { error: 'اكتب اسم الموظف.' };
  if (!/^[a-z0-9][a-z0-9-]{1,29}$/.test(slug) || RESERVED.includes(slug)) return { error: 'اسم اللينك حروف إنجليزي أو أرقام بس، زي mona.' };
  if (!phone) return { error: 'رقم التليفون مش مظبوط.' };
  const all = f.get('sees_all') === 'on';
  try {
    await auth.run((q) => id
      ? q(`update app.members set name=$1, slug=$2, phone=$3, sees_all=$4 where id=$5`, [name, slug, phone, all, id])
      : q(`insert into app.members (role, name, slug, phone, sees_all) values ('staff',$1,$2,$3,$4)`, [name, slug, phone, all]));
  } catch (e: any) {
    if (e?.code === '23505') return { error: 'اللينك ده متاخد لموظف تاني. اختار اسم غيره.' };
    throw e;
  }
  done();
  return { ok: 'اتحفظ.' };
}
export async function setActive(id: string, active: boolean) {
  await auth.requireAdmin();
  await auth.run((q) => q('update app.members set active=$2 where id=$1', [id, active]));
  done();
}
export async function saveAccount(_: State, f: FormData): Promise<State> {
  await auth.requireAdmin();
  const name = str(f, 'name').slice(0, 100);
  if (!name) return { error: 'اكتب اسم الحساب زي ما هو على ميتا.' };
  try { await auth.run((q) => q('insert into app.ad_accounts (name) values ($1)', [name])); }
  catch (e: any) { if (e?.code === '23505') return { error: 'الحساب ده موجود.' }; throw e; }
  done();
  return { ok: 'اتضاف.' };
}
export async function saveWhatsapp(_: State, f: FormData): Promise<State> {
  await auth.requireAdmin();
  const raw = str(f, 'whatsapp'), phone = raw ? normalizePhone(raw) : null;
  if (raw && !phone) return { error: 'الرقم مش مظبوط. اكتبه كامل، زي 01012345678.' };
  await auth.run((q) => q('update app.settings set whatsapp = $1', [phone]));
  done();
  return { ok: phone ? 'اتحفظ. العملاء هيبعتوا طلباتهم على الرقم ده.' : 'اتشال. الاختيارات اختفت من عند العملاء.' };
}
export async function setAccountActive(id: string, active: boolean) {
  await auth.requireAdmin();
  await auth.run((q) => q('update app.ad_accounts set active=$2 where id=$1', [id, active]));
  done();
}
/** لينك واحد شغال بس: الجديد بيوقف القديم */
export async function newClaudeLink(): Promise<string> {
  const me = await auth.requireAdmin();
  const token = newToken();
  await asSystem(async (q) => {
    await q('update app.claude_tokens set revoked_at=now() where revoked_at is null');
    await q('insert into app.claude_tokens (token_hash, created_by) values ($1,$2)', [sha256(token), me.id]);
  });
  done();
  return `/api/mcp/${token}`;
}
export async function changePassword(_: State, f: FormData): Promise<State> {
  const me = await auth.requireAdmin();
  const next = String(f.get('next') ?? '');
  if (next.length < 10) return { error: 'الباسورد الجديد لازم يكون 10 حروف أو أكتر.' };
  const error = await auth.changePassword(me.id, String(f.get('old') ?? ''), await hashPassword(next));
  return error ? { error } : { ok: 'الباسورد اتغير.' };
}
