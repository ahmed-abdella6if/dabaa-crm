'use client';
import { useActionState } from 'react';
import { choosePassword, loginAdmin, loginStaff, track } from '@/app/actions';
import { dayLabel, days, money, timeLabel } from '@/lib/text';
import type { ClientAd } from '@/lib/auth';

export function Door({ children }: { children: React.ReactNode }) {
  return (
    <main className="door">
      <div className="art"><div><img className="m" src="/mascot.png" alt="" /></div></div>
      <div className="form"><div><img className="w" src="/wordmark.png" alt="Aldab3 Marketing Agency" />{children}</div></div>
    </main>
  );
}
const Phone = ({ label }: { label: string }) => (
  <label className="field"><span>{label}</span>
    <input className="input ltr" name="phone" type="tel" inputMode="tel" autoComplete="tel" placeholder="01" required /></label>
);

export function AdminLogin() {
  const [s, act, busy] = useActionState(loginAdmin, {});
  return (
    <form action={act} className="stack">
      <h1>دخول الإدارة</h1>
      <label className="field"><span>الإيميل</span><input className="input ltr" name="email" type="email" autoComplete="username" required /></label>
      <label className="field"><span>الباسورد</span><input className="input ltr" name="password" type="password" autoComplete="current-password" required /></label>
      {s.error && <p className="alert e" role="alert">{s.error}</p>}
      <button className="btn p" disabled={busy}>{busy ? 'ثواني…' : 'ادخل'}</button>
    </form>
  );
}
export function SetPassword({ token, name, email }: { token: string; name: string; email: string }) {
  const [s, act, busy] = useActionState(choosePassword, {});
  return (
    <form action={act} className="stack">
      <div className="stack-s"><h1>أهلًا {name}</h1><p className="muted">اختار الباسورد بتاعك. محدش غيرك هيعرفه.</p></div>
      <input type="hidden" name="token" value={token} />
      <label className="field"><span>الإيميل اللي هتدخل بيه</span><input className="input ltr" type="email" autoComplete="username" value={email} readOnly /></label>
      <label className="field"><span>الباسورد</span><input className="input ltr" name="next" type="password" autoComplete="new-password" minLength={10} required /><small>10 حروف أو أكتر</small></label>
      <label className="field"><span>اكتبه تاني</span><input className="input ltr" name="again" type="password" autoComplete="new-password" minLength={10} required /></label>
      {s.error && <p className="alert e" role="alert">{s.error}</p>}
      <button className="btn p" disabled={busy}>{busy ? 'ثواني…' : 'احفظ وادخل'}</button>
    </form>
  );
}
export function StaffLogin({ slug, name }: { slug: string; name: string }) {
  const [s, act, busy] = useActionState(loginStaff, {});
  return (
    <form action={act} className="stack">
      <div className="stack-s"><h1>أهلًا {name}</h1><p className="muted">اكتب رقم تليفونك عشان تدخل على شغلك.</p></div>
      <input type="hidden" name="slug" value={slug} />
      <Phone label="رقم تليفونك" />
      {s.error && <p className="alert e" role="alert">{s.error}</p>}
      <button className="btn p" disabled={busy}>{busy ? 'ثواني…' : 'ادخل'}</button>
    </form>
  );
}

const RESULT: Record<string, string> = { messages: 'رسالة', purchases: 'عملية شراء', leads: 'عميل محتمل', views: 'مشاهدة', visits: 'زيارة للصفحة',
  clicks: 'ضغطة على اللينك', engagement: 'تفاعل', likes: 'إعجاب بالصفحة', reach: 'شخص وصلهم', other: 'نتيجة' };

function ClientCard({ a }: { a: ClientAd }) {
  const on = a.status === 'active';
  return (
    <article className="card stack">
      <div className="row between wrap">
        <span className={`pill ${on ? 'active' : ''}`}>{on ? 'إعلانك شغال' : 'الإعلان خلص'}</span>
        {on && a.remaining != null && <span className="muted small">باقي {days(a.remaining)} من {a.days}</span>}
      </div>
      <div className="stack-s"><h2>{a.name}</h2>{a.caption && <p className="muted small">{a.caption.slice(0, 160)}</p>}</div>
      {a.swapped_on && <p className="muted small">ده الإعلان الجديد، بدأ يوم {dayLabel(a.swapped_on)}.{a.updated_at && ' الصرف محسوب مع الإعلان اللي قبله.'}</p>}
      {a.updated_at ? <>
        <p><span className="results">{money(a.results ?? 0)}</span> <b>{RESULT[a.result_type ?? 'other']}</b></p>
        <dl className="figs" style={{ gridTemplateColumns: 'repeat(3,1fr)' }}>
          <div><dt>شخص شافوه</dt><dd>{money(a.reach)}</dd></div><div><dt>مرة ظهر</dt><dd>{money(a.impressions)}</dd></div>
          <div><dt>صرف الإعلان</dt><dd>{money(a.spend)} ج</dd></div>
        </dl>
        {a.pct != null && <div className="stack-s"><div className="row between small"><span>اتصرف من ميزانية الإعلان</span><b>{a.pct}%</b></div>
          <div className="bar"><i style={{ width: `${a.pct}%` }} /></div></div>}
        <p className="muted small">آخر تحديث {timeLabel(a.updated_at)}</p>
      </> : <p className="muted">النتايج هتظهر هنا مع أول تحديث.</p>}
    </article>
  );
}

export function Track() {
  const [s, act, busy] = useActionState(track, null as Awaited<ReturnType<typeof track>> | null);
  return (
    <div className="stack">
      <form action={act} className="stack">
        <div className="stack-s"><h1>تابع إعلانك</h1><p className="muted">اكتب رقم التليفون اللي اتفقت معانا بيه.</p></div>
        <Phone label="رقم تليفونك" />
        {s?.error && <p className="alert e" role="alert">{s.error}</p>}
        <button className="btn p" disabled={busy}>{busy ? 'ثواني…' : 'وريني إعلاني'}</button>
      </form>
      {s?.ads?.map((a, i) => <ClientCard key={i} a={a} />)}
    </div>
  );
}
