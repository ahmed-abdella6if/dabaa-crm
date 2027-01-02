'use server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import * as auth from '@/lib/auth';
import { hashPassword, newToken, sha256 } from '@/lib/crypto';
import { asMember, asSystem } from '@/lib/db';
import { autolink, ingest, claimNew } from '@/lib/ingest';
import { sheetAccounts } from '@/lib/data';
import { isId, link, MAX, moveCampaign, type State, str, writeAd, writeEntry, writeLink, writeNote } from '@/lib/ops';
import { addOursAccount, oursAccounts, rebookOurs } from '@/lib/ours';
import { ingestPrivate } from '@/lib/private-sheet';
import { parseFile, SheetError } from '@/lib/sheet';
import { claimOld, swapAd as swap, undoSwap as undo } from '@/lib/swap';
import { normalizePhone, parseAmount } from '@/lib/text';

const done = () => revalidatePath('/app', 'layout');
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
  redirect(m && m.role !== 'admin' && m.slug ? `/${m.slug}` : '/login');
}
export async function track(_: unknown, f: FormData) { return auth.clientAds(str(f, 'phone')); }

// ---------- الإعلانات ----------
export async function saveAd(f: FormData): Promise<State> {
  const me = await auth.requireMember();
  const s = await asMember(me.id, (q) => writeAd(q, me, f));
  if (!s.id) return s;
  if (!str(f, 'id')) await asSystem((q) => claimNew(q, s.id!));
  await asSystem(autolink); // ممكن الحملة تكون في الشيت من قبل كده
  done();
  return s;
}

/** لينك جديد مكان القديم. القديم بيفضل في السجل، ومفيش حد للعدد */
export async function addLink(id: string, raw: string): Promise<State> {
  await auth.requireMember();
  const s = await auth.run((q) => writeLink(q, id, raw));
  if (s.error) return s;
  done();
  return s;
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

/** ملاحظة على الإعلان. بتطلع في الداشبورد عند ضبع وخالد لحد ما كل واحد يراجعها */
export async function addNote(adId: string, body: string): Promise<State> {
  const me = await auth.requireMember();
  const [a] = isId(adId) ? await auth.run((q) => q<{ created_by: string }>('select created_by from app.ads where id = $1', [adId])) : [];
  if (!a || (me.role !== 'admin' && !me.sees_all && a.created_by !== me.id)) return { error: 'مش مسموحلك تكتب على الإعلان ده.' };
  const s = await auth.run((q) => writeNote(q, adId, body));
  if (!s.error) done();
  return s;
}
export async function reviewNote(id: string) {
  await auth.requireAdmin();
  if (isId(id)) await auth.run((q) => q('insert into app.note_reviews (note_id) select id from app.ad_notes where id = $1 on conflict do nothing', [id]));
  done();
}
export async function deleteNote(id: string) {
  await auth.requireMember();
  if (isId(id)) await auth.run((q) => q('delete from app.ad_notes where id = $1', [id]));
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
    const n = await asMember(me.id, (q) => ingestPrivate(q, sheet, str(f, 'account')));
    done();
    return { ok: `اترفع ${n} حملة على ${str(f, 'account')}. محدش بيشوفهم غيرك.` };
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
  const [c] = await asSystem(async (q) => { await autolink(q); return q<{ link: string | null }>('select link from app.campaigns where id = $1', [id]); });
  done();
  return { ok: c?.link ? 'اتحفظ، واتربط بإعلانه.' : 'اتحفظ. ظهر في الأساسي وسط الإعلانات النشطة.' };
}

export async function linkCampaign(id: string, target: string): Promise<State> {
  const me = await auth.requireAdmin();
  await asMember(me.id, (q) => moveCampaign(q, me, id, target));
  await asSystem(autolink);
  done();
  return {};
}

// ---------- إعلاناتنا، الالتزامات، التحويش، البرايفت ----------
export async function saveEntry(_: State, f: FormData): Promise<State> {
  const me = await auth.requireAdmin();
  try {
    const s = await asMember(me.id, (q) => writeEntry(q, me, f));
    if (s.id && str(f, 'kind') === 'ours') await asSystem(rebookOurs);
    if (s.id) done();
    return s;
  } catch (e) {
    if (e instanceof SheetError) return { error: e.message };
    throw e;
  }
}

export async function deleteEntry(kind: string, id: string) {
  await auth.requireAdmin();
  const table = ({ ours: 'our_ads', savings: 'savings', obligations: 'obligations', private: 'private_entries' } as Record<string, string>)[kind];
  if (table) await auth.run((q) => q(`delete from app.${table} where id=$1${table === 'our_ads' ? ' and campaign_id is null' : ''}`, [id]));
  if (kind === 'ours') await asSystem(rebookOurs);
  done();
}

// ---------- الفريق ----------
const RESERVED = ['app', 'api', 'login', 'setup', 'admin', 'icon', 'track', 'www', 'watch'];
export async function saveStaff(_: State, f: FormData): Promise<State> {
  await auth.requireAdmin();
  const id = str(f, 'id'), name = str(f, 'name').slice(0, 60), slug = str(f, 'slug').toLowerCase(), phone = normalizePhone(str(f, 'phone'));
  if (!name) return { error: 'اكتب الاسم.' };
  if (!/^[a-z0-9][a-z0-9-]{1,29}$/.test(slug) || RESERVED.includes(slug)) return { error: 'اسم اللينك حروف إنجليزي أو أرقام بس، زي mona.' };
  if (!phone) return { error: 'رقم التليفون مش مظبوط.' };
  const role = str(f, 'role') === 'viewer' ? 'viewer' : 'staff', all = role === 'staff' && f.get('sees_all') === 'on';
  try {
    await auth.run((q) => id
      ? q(`update app.members set name=$1, slug=$2, phone=$3, sees_all=$4, role=$5 where id=$6`, [name, slug, phone, all, role, id])
      : q(`insert into app.members (role, name, slug, phone, sees_all) values ($5,$1,$2,$3,$4)`, [name, slug, phone, all, role]));
  } catch (e: any) {
    if (e?.code === '23505') return { error: 'اللينك ده متاخد لحد تاني. اختار اسم غيره.' };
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
/** بيشتغل بصلاحية ضبع نفسه. لينك واحد شغال بس: الجديد بيوقف القديم */
export async function newClaudeLink(): Promise<string> {
  const me = await auth.requireAdmin();
  if (me.private_kind !== 'net') throw new Error('لينك كلود لضبع بس');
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
