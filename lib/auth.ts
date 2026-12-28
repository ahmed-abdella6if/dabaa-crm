import 'server-only';
import { cache } from 'react';
import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { asMember, asSystem, type Q } from './db.ts';
import { checkPassword, newToken, sha256 } from './crypto.ts';
import { usePasswordLink } from './invite.ts';
import { POST_PREFIX } from './match.ts';
import { latinDigits, normalizePhone, withoutPhone } from './text.ts';

export type Member = {
  id: string; role: 'admin' | 'staff'; name: string; slug: string | null; private_kind: 'net' | 'balance'; sees_all: boolean;
};
const COOKIE = 'ab_session';
const DAYS = 60;

async function ip() {
  const h = await headers();
  return h.get('x-real-ip') ?? h.get('x-forwarded-for')?.split(',')[0].trim() ?? 'local';
}

/** بيعد المحاولات الغلط بس */
async function blocked(key: string, max: number, minutes: number) {
  return asSystem(async (q) => {
    const [r] = await q<{ n: number }>(
      `select count(*)::int as n from app.attempts where key = $1 and at > now() - make_interval(mins => $2::int)`, [key, minutes]);
    return r.n >= max;
  });
}
const miss = (key: string) => asSystem(async (q) => {
  await q(`delete from app.attempts where at < now() - interval '1 day'`);
  await q('insert into app.attempts (key) values ($1)', [key]);
});

async function startSession(memberId: string) {
  const token = newToken();
  await asSystem(async (q) => {
    await q('delete from app.sessions where expires_at < now()');
    await q(`insert into app.sessions (token_hash, member_id, expires_at) values ($1, $2, now() + make_interval(days => $3::int))`,
      [sha256(token), memberId, DAYS]);
  });
  (await cookies()).set(COOKIE, token, {
    httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', path: '/', maxAge: DAYS * 86400 });
}

export async function loginAdmin(email: string, password: string): Promise<string | null> {
  const mail = email.trim().toLowerCase();
  const key = `admin:${mail}`, keyIp = `admin-ip:${await ip()}`;
  if ((await blocked(key, 10, 15)) || (await blocked(keyIp, 30, 60))) return 'محاولات كتير غلط. استنى ربع ساعة وجرب تاني.';
  const [m] = await asSystem((q) => q<{ id: string; password_hash: string }>(
    `select id, password_hash from app.members where email = $1 and role = 'admin' and active`, [mail]));
  if (!m || !(await checkPassword(password, m.password_hash))) {
    await miss(key); await miss(keyIp);
    return 'الإيميل أو الباسورد غلط.';
  }
  await startSession(m.id);
  return null;
}

/** أول باسورد من اللينك، وبيدخل على طول */
export async function setPassword(token: string, hash: string): Promise<boolean> {
  const id = await asSystem((q) => usePasswordLink(q, token, hash));
  if (id) await startSession(id);
  return !!id;
}

export async function loginStaff(slug: string, phone: string): Promise<string | null> {
  const key = `staff:${await ip()}`;
  if (await blocked(key, 30, 60)) return 'محاولات كتير غلط. جرب تاني بعد ساعة.';
  const p = normalizePhone(phone);
  const [m] = p ? await asSystem((q) => q<{ id: string; active: boolean }>(
    `select id, active from app.members where slug = $1 and phone = $2 and role = 'staff'`, [slug, p])) : [];
  if (!m) { await miss(key); return 'الرقم ده مش متسجل على اللينك ده.'; }
  if (!m.active) return 'الحساب ده متوقف. كلّم الإدارة.';
  await startSession(m.id);
  return null;
}

export async function logout() {
  const jar = await cookies();
  const t = jar.get(COOKIE)?.value;
  if (t) await asSystem((q) => q('delete from app.sessions where token_hash = $1', [sha256(t)]));
  jar.delete(COOKIE);
}

export const currentMember = cache(async (): Promise<Member | null> => {
  const t = (await cookies()).get(COOKIE)?.value;
  if (!t) return null;
  const [m] = await asSystem((q) => q<Member>(
    `select m.id, m.role, m.name, m.slug, m.private_kind, m.sees_all from app.sessions s join app.members m on m.id = s.member_id
     where s.token_hash = $1 and s.expires_at > now() and m.active`, [sha256(t)]));
  return m ?? null;
});

export async function requireMember() { return (await currentMember()) ?? redirect('/login'); }
export async function requireAdmin() {
  const m = await requireMember();
  if (m.role !== 'admin') redirect('/app');
  return m;
}
/** ينفذ بصلاحية اللي داخل */
export async function run<T>(fn: (q: Q) => Promise<T>) { return asMember((await requireMember()).id, fn); }

export async function changePassword(memberId: string, old: string, hash: string) {
  const key = `pw:${memberId}`;
  if (await blocked(key, 10, 15)) return 'محاولات كتير غلط. استنى ربع ساعة.';
  const [m] = await asSystem((q) => q<{ password_hash: string }>(`select password_hash from app.members where id = $1 and role = 'admin'`, [memberId]));
  if (!m || !(await checkPassword(old, m.password_hash))) { await miss(key); return 'الباسورد القديم غلط.'; }
  const keep = sha256((await cookies()).get(COOKIE)?.value ?? '');
  await asSystem(async (q) => {
    await q('update app.members set password_hash = $2 where id = $1', [memberId, hash]);
    await q('delete from app.sessions where member_id = $1 and token_hash <> $2', [memberId, keep]);
  });
  return null;
}

// ---------- صفحة العميل ----------
export type ClientAd = {
  name: string; number: number | null; caption: string | null; status: 'active' | 'waiting' | 'done'; remaining: number | null; days: number | null;
  spend: number | null; pct: number | null; results: number | null; result_type: string | null;
  reach: number | null; impressions: number | null; updated_at: string | null; swapped_on: string | null;
};

export async function clientAds(phoneRaw: string): Promise<{ error?: string; ads?: ClientAd[]; phone?: string; whatsapp?: string | null }> {
  const key = `client:${await ip()}`;
  if (await blocked(key, 30, 60)) return { error: 'محاولات كتير. جرب تاني بعد ساعة.' };
  const phone = normalizePhone(latinDigits(phoneRaw));
  if (!phone) return { error: 'اكتب رقم التليفون كامل، زي 01012345678.' };
  // المحول والصافي والمكسب مبيطلعوش من هنا خالص
  // البرايفت وإعلاناتنا مبيظهروش هنا
  const at = `to_char(%s at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') as updated_at`;
  const ads = await asSystem(async (q) => [
    ...await q<ClientAd>(`
    select a.name, a.number, a.caption, a.status, a.remaining, a.days, a.spend,
      case when a.spend is not null then least(100, round(a.spend / a.net * 100))::int end as pct,
      top.results::float8 as results, top.result_type, s.reach::float8 as reach, s.impressions::float8 as impressions,
      ${at.replace('%s', 's.updated_at')},
      (select (max(at) at time zone 'Africa/Cairo')::date::text from app.ad_swaps where ad_id = a.id) as swapped_on
    from app.ads_v a
    left join lateral (select sum(reach) as reach, sum(impressions) as impressions, max(updated_at) as updated_at
      from app.campaigns where ad_id = a.id and swap_id is null) s on true
    left join lateral (select sum(results) as results, result_type from app.campaigns where ad_id = a.id and swap_id is null
      group by result_type order by sum(spend) desc limit 1) top on true
    where (a.client_phone = $1 or (a.client_phone is null
        and exists (select 1 from app.campaigns c where c.ad_id = a.id and coalesce(c.phone_fix, c.phone) = $1)))
      and (a.status = 'active' or coalesce(a.completed_at::date, a.stopped_on, a.start_date + a.days) > app.today() - 45)
    order by a.status = 'active' desc, a.start_date desc limit 30`, [phone]),
    // حملات عليها الرقم في اسمها ولسه متسجلتش كإعلان
    ...await q<ClientAd>(`
    select c.name, null as number, null as caption, case when c.running then 'active' else 'done' end as status, null as remaining, null as days,
      c.spend::float8 as spend, null as pct, c.results::float8 as results, c.result_type, c.reach::float8 as reach,
      c.impressions::float8 as impressions, ${at.replace('%s', 'c.updated_at')}, null as swapped_on
    from app.campaigns c where c.link is null and coalesce(c.phone_fix, c.phone) = $1
      and (c.running or c.updated_at > now() - interval '45 days')
    order by c.running desc, c.spend desc limit 30`, [phone]),
  ].map((a) => ({ ...a, name: withoutPhone(a.name.replace(POST_PREFIX, '')) || 'إعلانك' })));
  if (!ads.length) { await miss(key); return { error: 'مفيش إعلانات على الرقم ده دلوقتي. اتأكد من الرقم أو كلّمنا.' }; }
  const [w] = await asSystem((q) => q<{ whatsapp: string | null }>('select whatsapp from app.settings'));
  return { ads, phone, whatsapp: w?.whatsapp };
}
