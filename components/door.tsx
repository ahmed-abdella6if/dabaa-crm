'use client';
import { useActionState, useState } from 'react';
import { CircleStop, MessageCircle, TrendingUp } from 'lucide-react';
import { choosePassword, loginAdmin, loginStaff, track } from '@/app/actions';
import { COST, price, dayLabel, days, money, parseAmount, RESULT, requestText, timeLabel, waPhone } from '@/lib/text';
import type { ClientAd, PastAd } from '@/lib/client';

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


/** إيقاف أو زيادة ميزانية. الموقع مبيغيرش حاجة، بيفتح واتساب برسالة جاهزة بس */
function Ask({ a, phone, whatsapp }: { a: ClientAd; phone: string; whatsapp: string }) {
  const [want, setWant] = useState<'stop' | 'more' | null>(null);
  const [raw, setRaw] = useState('');
  const [err, setErr] = useState('');
  const to = Math.round(parseAmount(raw) ?? 0), more = want === 'more';
  const pick = (w: 'stop' | 'more') => { setWant(want === w ? null : w); setErr(''); };
  const check = (e: React.MouseEvent) => {
    const m = !more ? '' : to <= 0 || to > 9_999_999 ? 'اكتب الميزانية الجديدة بالأرقام.' : a.spend != null && to <= a.spend ? `إعلانك صرف ${money(a.spend)} جنيه. اكتب رقم أكبر.` : '';
    setErr(m); if (m) e.preventDefault();
  };
  return (
    <div className="ask stack-s">
      <div className="row"><button type="button" className="btn s grow" aria-pressed={want === 'stop'} onClick={() => pick('stop')}><CircleStop size={18} />وقّف الإعلان</button>
        <button type="button" className="btn s grow" aria-pressed={more} onClick={() => pick('more')}><TrendingUp size={18} />زوّد الميزانية</button></div>
      {want && <>
        {more && <label className="field"><span>عايز الميزانية كلها تبقى كام؟</span><input className="input" inputMode="decimal" value={raw} onChange={(e) => { setRaw(e.target.value); setErr(''); }} placeholder="1500" /><small>المبلغ كله بالجنيه، مش الزيادة بس.</small></label>}
        {err && <p className="alert e" role="alert">{err}</p>}
        <a className="btn p" href={`https://wa.me/${waPhone(whatsapp)}?text=${encodeURIComponent(requestText(a, phone, more ? to : undefined))}`} target="_blank" rel="noopener noreferrer" onClick={check}><MessageCircle size={19} />كمّل على واتساب</a>
        <p className="muted small">الرسالة هتبقى جاهزة، دوس إرسال بس. {more ? 'الميزانية هتزيد' : 'الإعلان هيقف'} بعد ما الفريق يرد عليك.</p>
      </>}
    </div>
  );
}

function ClientCard({ a, phone, whatsapp }: { a: ClientAd; phone?: string; whatsapp?: string | null }) {
  return (
    <article className="card stack">
      <div className="row between wrap">
        <span className="pill active">إعلانك شغال</span>
        {a.remaining != null && <span className="muted small">باقي {days(a.remaining)} من {a.days}</span>}
      </div>
      <div className="stack-s"><h2>{a.name}</h2>{a.caption && <p className="muted small">{a.caption.slice(0, 160)}</p>}</div>
      <div className="total"><span>توتال صرف الإعلان</span>{a.spend == null ? <span className="small">هيظهر مع أول تحديث</span> : <b>{money(a.spend)} ج</b>}</div>
      {(a.budget != null || a.planned != null || a.starts || a.ends) && <dl className="when">
        {a.budget != null && (a.budget_type === 'daily' || a.planned == null) && <div><dt>ميزانية الحملة</dt><dd>{money(a.budget)} ج {a.budget_type === 'daily' ? 'في اليوم' : 'للمدة كلها'}</dd></div>}
        {a.planned != null && <div><dt>هيصرف في المدة كلها</dt><dd>{money(a.planned)} ج</dd></div>}
        {a.starts && <div><dt>بدأ يوم</dt><dd>{fullDay(a.starts)}</dd></div>}
        {a.ends && <div><dt>هينتهي يوم</dt><dd>{fullDay(a.ends)}</dd></div>}
      </dl>}
      {a.swapped_on && <p className="muted small">الإعلان ده نزل مكان اللي قبله يوم {dayLabel(a.swapped_on)}.{a.spend != null && ' الصرف محسوب مع الإعلان اللي قبله.'}</p>}
      {a.updated_at ? <>
        <p><span className="results">{money(a.results ?? 0)}</span> <b>{RESULT[a.result_type ?? 'other']}</b></p>
        {a.cost != null && <p className="total"><span>{COST[a.result_type ?? 'other'] ?? COST.other}</span><b>{price(a.cost)} ج</b></p>}
        <dl className="figs" style={{ gridTemplateColumns: 'repeat(2,1fr)' }}>
          <div><dt>شخص شافوه</dt><dd>{money(a.reach)}</dd></div><div><dt>مرة ظهر</dt><dd>{money(a.impressions)}</dd></div>
        </dl>
        {a.pct != null && <div className="stack-s"><div className="row between small"><span>اتصرف من ميزانية الإعلان</span><b>{a.pct}%</b></div>
          <div className="bar"><i style={{ width: `${a.pct}%` }} /></div></div>}
        <p className="muted small">آخر تحديث {timeLabel(a.updated_at)}</p>
      </> : <p className="muted">النتايج هتظهر هنا مع أول تحديث.</p>}
      {phone && whatsapp && <Ask a={a} phone={phone} whatsapp={whatsapp} />}
    </article>
  );
}

const fullDay = (d: string) => d.split('-').map(Number).reverse().join('/');
const adsCount = (n: number) => (n === 1 ? 'إعلان واحد' : n === 2 ? 'إعلانين' : `${n} ${n <= 10 ? 'إعلانات' : 'إعلان'}`);
function History({ past, total, count }: { past: PastAd[]; total: number; count: number }) {
  return (
    <section className="card stack"><div><h2 style={{ margin: 0 }}>إعلاناتك اللي فاتت</h2><p className="muted small">عملت معانا {adsCount(count)}، وصرفوا كلهم {money(total)} ج.</p></div>
      <div className="list">{past.map((p, i) => <div key={i} className="stack-s">
        <div className="row between"><b style={{ overflowWrap: 'anywhere' }}>{p.name}</b><b style={{ whiteSpace: 'nowrap' }}>{p.spend == null ? '—' : `${money(p.spend)} ج`}</b></div>
        <p className="muted small">{p.kind === 'ad' ? 'بدأ' : p.kind === 'swap' ? 'اتبدّل' : 'آخر تحديث'} {fullDay(p.day)}{p.ends && ` وخلص ${fullDay(p.ends)}`}{p.results != null && <> · {money(p.results)} {RESULT[p.result_type ?? 'other'] ?? RESULT.other}{p.cost != null && ` · ${COST[p.result_type ?? 'other'] ?? COST.other} ${price(p.cost)} ج`}</>}{p.inner && ' · صرفه محسوب مع الإعلان اللي بعده'}</p>
      </div>)}</div></section>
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
      {(s?.ads?.length ?? 0) > 1 && <h2 style={{ margin: 0 }}>شغال دلوقتي: {adsCount(s!.ads!.length)}</h2>}
      {s?.ads?.map((a, i) => <ClientCard key={i} a={a} phone={s.phone} whatsapp={s.whatsapp} />)}
      {!!s?.past?.length && <History past={s.past} total={s.total ?? 0} count={(s.ads?.length ?? 0) + s.past.length} />}
    </div>
  );
}
