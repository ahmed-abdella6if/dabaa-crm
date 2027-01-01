'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useRef, useState, useTransition } from 'react';
import { Check, Circle, Copy, ExternalLink, MessageCircle, Pencil, Plus, RefreshCw, Trash2, Undo2 } from 'lucide-react';
import { addLink, deleteAd, finishAd, saveAd, swapAd, toggleReview, undoSwap } from '@/app/actions';
import type { Ad, AdFor } from '@/lib/data';
import { dayLabel, days, FOR, money, parseAmount, siteOrigin, waPhone } from '@/lib/text';
import { Results } from './results';
import { Drop, Pick, sendShot, View } from './shots';

/** all = يعدّل إعلانات غيره كمان */
type Me = { id: string; admin: boolean; all: boolean };
type Admins = { id: string; name: string }[];

export function Status({ ad }: { ad: Ad }) {
  if (ad.status === 'active') return <span className="pill active">نشط · باقي {days(ad.remaining)} من {ad.days}</span>;
  if (ad.status === 'waiting') return <span className="pill waiting">منتظر اسكرين السحب</span>;
  return <span className="pill">خالص</span>;
}
export function Figs({ ad }: { ad: Ad }) {
  if (ad.owner_id) return (
    <dl className="figs">
      <div><dt>الصافي</dt><dd>{money(ad.net)}</dd></div>
      <div className={ad.over > 0 ? 'none' : ''}><dt>صرف</dt><dd>{money(ad.spend)}</dd></div>
      <div><dt>فاضل</dt><dd>{money(Math.max(0, ad.net - (ad.spend ?? 0)))}</dd></div>
    </dl>
  );
  return (
    <dl className="figs">
      <div className={ad.transferred == null ? 'none' : ''}><dt>محول</dt><dd>{ad.transferred == null ? 'محولش' : money(ad.transferred)}</dd></div>
      <div><dt>الصافي</dt><dd>{money(ad.net)}</dd></div>
      <div className={ad.over > 0 ? 'none' : ''}><dt>صرف</dt><dd>{money(ad.spend)}</dd></div>
      <div className={`profit ${(ad.profit ?? 0) < 0 ? 'neg' : ''}`}><dt>المكسب</dt><dd>{money(ad.profit)}</dd></div>
    </dl>
  );
}
function Reviews({ ad, me, admins }: { ad: Ad; me: Me; admins: Admins }) {
  const [busy, go] = useTransition();
  return (
    <div className="row wrap">{admins.filter((a) => !ad.owner_id || a.id === ad.owner_id).map((a) => {
      const on = ad.reviews.includes(a.id);
      const body = <>{on ? <Check size={18} /> : <Circle size={18} />}{on ? `${a.name} راجع` : `مراجعة ${a.name}`}</>;
      return a.id === me.id
        ? <button key={a.id} className={`btn s grow ${on ? 'on' : ''}`} aria-pressed={on} disabled={busy} onClick={() => go(() => toggleReview(ad.id))}>{body}</button>
        : <span key={a.id} className={`row small grow ${on ? 'good b' : 'muted'}`} style={{ justifyContent: 'center' }}>{body}</span>;
    })}</div>
  );
}
const SHOTS = [['activation', 'التفعيل'], ['transfer', 'التحويل'], ['withdrawal', 'السحب']] as const;
export function Shots({ ad, editable, replace }: { ad: Ad; editable: boolean; replace?: boolean }) {
  return <>
    <div className="shots">{SHOTS.map(([k, t]) => {
      const s = ad.shots.find((x) => x.kind === k);
      if (k === 'transfer' && ad.owner_id && !s) return null; // تبع ضبع أو خالد: مفيش محول
      return <div key={k} className="stack-s">{s ? <View id={s.id} label={t} /> : editable && !(k === 'withdrawal' && ad.status !== 'done') ? <Drop kind={k} target={ad.id} label={`ضيف ${t}`} /> : <div className="shot muted" style={{ cursor: 'default' }}>{k === 'withdrawal' ? 'السحب لما يخلص' : `مفيش ${t}`}</div>}
        {s && replace && editable && <Drop kind={k} target={ad.id} label="غيّرها" name={`غيّر ${t}`} />}</div>;
    })}</div>
    {replace && editable && <p className="paste-tip line">خدت اسكرين؟ الصقها هنا على طول بـ <bdi>Ctrl+V</bdi></p>}
  </>;
}
const round = (n: number) => Math.round(n * 100) / 100;
const oldSpend = (ad: Ad) => round(ad.swaps.reduce((s, w) => s + w.spend, 0));

export function Finish({ ad }: { ad: Ad }) {
  const r = useRouter();
  const d = useRef<HTMLDialogElement>(null);
  // بعد التبديل بنسأل عن الجديد بس، والقديم متسجل صرفه
  const old = oldSpend(ad);
  const [spend, setSpend] = useState(ad.spend == null || (old && ad.spend <= old) ? '' : String(round(ad.spend - old)));
  const [file, setFile] = useState<File | null>(null);
  const [st, set] = useState<{ busy?: boolean; err?: string }>({});
  const has = ad.shots.some((s) => s.kind === 'withdrawal');
  return <>
    <button className="btn d s grow" onClick={() => d.current?.showModal()}>اسكرين السحب</button>
    <dialog ref={d}><form className="stack" onSubmit={async (e) => {
      e.preventDefault();
      if (!file && !has) return set({ err: 'حط اسكرين السحب الأول.' });
      set({ busy: true });
      try {
        if (file) await sendShot('withdrawal', ad.id, file);
        const s = await finishAd(ad.id, spend);
        if (s.error) return set({ err: s.error });
        set({}); d.current?.close(); r.refresh();
      } catch (x: any) { set({ err: x.message }); }
    }}>
      <h2>اقفل إعلان {ad.name}</h2>
      <Pick label={has ? 'اسكرين جديدة (لو عايز تغيرها)' : 'اسكرين السحب'} file={file} onPick={setFile} />
      <label className="field"><span>{old ? 'الإعلان الجديد صرف كام؟' : 'الإعلان صرف كام؟'}</span><input className="input" inputMode="decimal" value={spend} onChange={(e) => setSpend(e.target.value)} required />
        <small>{old > 0 && <>القديم صرف {money(old)}، يبقى المجموع {money(old + (parseAmount(spend) ?? 0))}. </>}الصافي {money(ad.net)}. أي زيادة بتتخصم من المكسب.</small></label>
      {st.err && <p className="alert e" role="alert">{st.err}</p>}
      <div className="row"><button className="btn p grow" disabled={st.busy}>{st.busy ? 'بيتحفظ…' : 'خلّص الإعلان'}</button>
        <button type="button" className="btn" onClick={() => d.current?.close()}>إلغاء</button></div>
    </form></dialog>
  </>;
}
export function SwapAd({ ad }: { ad: Ad }) {
  const d = useRef<HTMLDialogElement>(null);
  const [n, setN] = useState(0);
  return <>
    <button className="btn s grow" onClick={() => { setN(n + 1); d.current?.showModal(); }}><RefreshCw size={17} />بدّل الإعلان</button>
    <dialog ref={d}>{n > 0 && <SwapForm key={n} ad={ad} close={() => d.current?.close()} />}</dialog>
  </>;
}
function SwapForm({ ad, close }: { ad: Ad; close: () => void }) {
  const r = useRouter();
  const before = oldSpend(ad);
  const [spend, setSpend] = useState(ad.spend == null || (before && ad.spend <= before) ? '' : String(round(ad.spend - before)));
  const [stop, setStop] = useState<File | null>(null);
  const [act, setAct] = useState<File | null>(null);
  const [st, set] = useState<{ busy?: boolean; err?: string }>({});
  const saved = useRef(false);
  const v = parseAmount(spend), left = v == null ? null : round(ad.net - before - v);
  return (
    <form className="stack" onSubmit={async (e) => {
      e.preventDefault();
      const f = new FormData(e.currentTarget);
      if (!stop && !saved.current) return set({ err: 'حط اسكرين وقف الإعلان القديم.' });
      set({ busy: true });
      try {
        // لو صورة فشلت بعد الحفظ، المرة التانية ترفع الصور بس
        if (!saved.current) { const s = await swapAd(ad.id, f); if (s.error) return set({ err: s.error }); saved.current = true; }
        if (stop) { await sendShot('swap', ad.id, stop); setStop(null); }
        if (act) { await sendShot('activation', ad.id, act); setAct(null); }
        close(); r.refresh();
      } catch (x: any) { set({ err: saved.current ? `الإعلان اتبدّل، بس ${x.message}` : 'محفظش. اتأكد من النت وجرب تاني.' }); }
    }}>
      <div className="stack-s"><h2>بدّل إعلان {ad.name}</h2><p className="muted small">نفس العميل ونفس الفلوس. القديم هيتحفظ في سجل الإعلان.</p></div>
      <label className="field"><span>القديم صرف كام؟</span><input className="input" name="spend" inputMode="decimal" value={spend} onChange={(e) => setSpend(e.target.value)} required /></label>
      {left != null && <p className={`alert ${left > 0 ? 'k' : 'e'}`} role="status">{left > 0 ? <>متبقي للإعلان الجديد: <b>{money(left)}</b> من {money(ad.net)}</> : left < 0 ? <>القديم صرف زيادة عن الصافي {money(-left)}. أي صرف جديد هيتخصم من المكسب.</> : 'الصافي خلص كله. أي صرف جديد هيتخصم من المكسب.'}</p>}
      <label className="field"><span>اسم الحملة الجديدة</span><input className="input" name="name" required maxLength={200} /><small>زي ما هو على Ads Manager، ومختلف عن القديم. واكتب فيه رقم العميل.</small></label>
      <label className="field"><span>كابشن الإعلان الجديد</span><textarea className="input" name="caption" rows={3} /></label>
      <label className="field"><span>لينك البوست الجديد</span><input className="input ltr" name="post_url" inputMode="url" placeholder="https://" required /></label>
      <label className="field"><span>الجديد هيشتغل كام يوم؟</span><input className="input" name="days" inputMode="numeric" defaultValue={ad.remaining || ''} required /><small>{ad.remaining ? `الباقي من القديم ${days(ad.remaining)}. غيّره لو هتزودوا أيام.` : 'أيام القديم خلصت. اكتب أيام الجديد من النهارده.'}</small></label>
      <div className="grid2"><Pick label="اسكرين وقف القديم" file={stop} onPick={setStop} /><Pick label="اسكرين تفعيل الجديد" file={act} onPick={setAct} /></div>
      {st.err && <p className="alert e" role="alert">{st.err}</p>}
      <div className="row"><button className="btn p grow" disabled={st.busy}>{st.busy ? 'بيتحفظ…' : 'بدّل الإعلان'}</button>
        <button type="button" className="btn" onClick={() => { close(); if (saved.current) r.refresh(); }}>{saved.current ? 'اقفل' : 'إلغاء'}</button></div>
    </form>
  );
}
export const PostLink = ({ url }: { url: string }) => <a className="btn s" href={url} target="_blank" rel="noopener noreferrer"><ExternalLink size={17} />افتح البوست</a>;
/** الإعلانات اللي اتبدلت، الأحدث فوق */
export function Swaps({ ad, editable }: { ad: Ad; editable: boolean }) {
  const [busy, go] = useTransition();
  const [err, setErr] = useState('');
  if (!ad.swaps.length) return null;
  return (
    <section className="card stack"><h2 style={{ margin: 0 }}>الإعلانات اللي قبله</h2>
      <p className="muted small">الصرف اللي فوق محسوب على الكل. الإعلان الحالي صرف {money(Math.max(0, round((ad.spend ?? 0) - oldSpend(ad))))}.</p>
      <div className="list">{ad.swaps.map((s, i) => <div key={s.id} className="stack-s">
        <div className="row between"><b style={{ overflowWrap: 'anywhere' }}>{s.name}</b><b>{money(s.spend)}</b></div>
        <p className="muted small">اتبدّل يوم {dayLabel(s.day)}</p>
        {s.caption && <p className="small">{s.caption.slice(0, 160)}</p>}
        <div className="shots">{s.act_shot && <View id={s.act_shot} label="التفعيل" />}{s.stop_shot ? <View id={s.stop_shot} label="الوقف" /> : editable && i === 0 && <Drop kind="swap" target={ad.id} label="ضيف الوقف" />}</div>
        <div className="row wrap">{s.post_url && <PostLink url={s.post_url} />}
          {i === 0 && editable && ad.status !== 'done' && <button className="btn s" disabled={busy} onClick={() => confirm(`ترجّع "${s.name}" مكان الإعلان الحالي؟`) && go(async () => { const x = await undoSwap(s.id); setErr(x.error ?? ''); })}><Undo2 size={17} />رجّع التبديل</button>}</div>
      </div>)}</div>{err && <p className="alert e" role="alert">{err}</p>}
    </section>
  );
}
const short = (u: string) => u.replace(/^https?:\/\/(www\.)?/, '');
/** لينكات البوست: الحالي فوق، والقديم سجل تحته. جوه فورم التعديل، فمن غير form خاصة بيها */
export function Links({ ad, editable }: { ad: Ad; editable: boolean }) {
  const r = useRouter();
  const [open, setOpen] = useState(!ad.post_url && editable);
  const [v, setV] = useState('');
  const [st, set] = useState<{ err?: string; ok?: string }>({});
  const [busy, go] = useTransition();
  const save = () => go(async () => {
    const s = await addLink(ad.id, v).catch(() => ({ error: 'محفظش. اتأكد من النت وجرب تاني.', ok: undefined }));
    set({ err: s.error, ok: s.ok });
    if (!s.error) { setV(''); r.refresh(); } // الخانة بتفضل مفتوحة عشان اللي بعده
  });
  const row = (url: string, day: string | null, by: string | null, now: boolean) => <div key={url} className="stack-s">
    <a className="ltr small" style={{ overflowWrap: 'anywhere', textAlign: 'end', textDecoration: 'underline' }} href={url} target="_blank" rel="noopener noreferrer">{short(url).slice(0, 90)}</a>
    <div className="row between small muted"><span>{day && `اتضاف ${dayLabel(day)}`}{by && ` · ${by}`}</span>{now && <span className="pill active">الحالي</span>}</div></div>;
  return (
    <div className="field"><span>لينك البوست</span>
      <div className="stack-s">
        {ad.post_url && row(ad.post_url, ad.link_day, ad.link_by, true)}
        {ad.links.length > 0 && <details open={ad.links.length <= 3}><summary>اللينكات القديمة ({ad.links.length})</summary><div className="list">{ad.links.map((l) => row(l.url, l.day, l.by, false))}</div></details>}
        {editable && (open ? <div className="row"><input className="input ltr grow" inputMode="url" placeholder="https://" aria-label="لينك البوست الجديد" value={v} onChange={(e) => { setV(e.target.value); set({}); }}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); if (!busy) save(); } }} /><button type="button" className="btn" disabled={busy || !v.trim()} onClick={save}>{busy ? 'بيتحفظ…' : 'ضيف'}</button></div>
          : <div><button type="button" className="btn s" onClick={() => setOpen(true)}><Plus size={17} />إضافة لينك</button></div>)}
        {st.err && <p className="alert e" role="alert">{st.err}</p>}{st.ok && <p className="alert k" role="status">{st.ok}</p>}
      </div></div>
  );
}
export function ClientLink({ phone }: { phone: string }) {
  const [ok, set] = useState(false);
  const text = () => `أهلًا، ده لينك متابعة إعلانك:\n${siteOrigin(location.origin)}\nاكتب رقم تليفونك ${phone} وهتشوف إعلانك جاب كام نتيجة وفاضله كام يوم.`;
  return (
    <div className="row wrap">
      <button className="btn s" onClick={() => window.open(`https://wa.me/${waPhone(phone)}?text=${encodeURIComponent(text())}`, '_blank', 'noopener')}><MessageCircle size={18} />ابعت لينك المتابعة واتساب</button>
      <button className="btn s" onClick={async () => { await navigator.clipboard.writeText(text()); set(true); setTimeout(() => set(false), 2000); }}><Copy size={18} />{ok ? 'اتنسخت' : 'انسخ الرسالة'}</button>
    </div>
  );
}
export function DeleteAd({ id, name }: { id: string; name: string }) {
  const [busy, go] = useTransition();
  return <button className="btn danger s" disabled={busy} onClick={() => confirm(`تمسح إعلان "${name}"؟ أرقامه هتتشال من الحسابات، والاسكرينات هتفضل محفوظة.`) && go(() => deleteAd(id))}><Trash2 size={18} />امسح الإعلان</button>;
}

export function AdCard({ ad, me, admins }: { ad: Ad; me: Me; admins: Admins }) {
  const mine = me.all || ad.created_by === me.id;
  return (
    <article className="card ad">
      <div className="row between wrap"><span className="row wrap"><Status ad={ad} />{ad.swaps.length > 0 && <span className="pill">اتبدّل</span>}{ad.for !== 'client' && <span className={`pill ${ad.owner_id ? 'new' : ''}`}>{FOR[ad.for]}</span>}{ad.notes.length > 0 && <span className="pill waiting">ملاحظة</span>}</span><span className={`pill ${ad.client_type === 'new' ? 'new' : ''}`}>{ad.client_type === 'new' ? 'عميل جديد' : 'عميل قديم'}</span></div>
      <div><h3><Link href={`/app/ads/${ad.id}`}>{ad.name}</Link></h3>
        <p className="muted small">{ad.number != null && <>تفعيلة {ad.number} · </>}{dayLabel(ad.start_date)}{ad.account_name && <> · <bdi>{ad.account_name}</bdi></>} · {ad.created_by_name}</p></div>
      <Shots ad={ad} editable={mine} />
      <Figs ad={ad} />
      <Results rows={ad.results} />
      <Reviews ad={ad} me={me} admins={admins} />
      <div className="row wrap">{mine && ad.status !== 'done' && <><Finish ad={ad} /><SwapAd ad={ad} /></>}
        <Link className="btn s grow" href={`/app/ads/${ad.id}`}><Pencil size={17} />{mine ? 'عدّل' : 'افتح'}</Link></div>
    </article>
  );
}

export type Prefill = { campaign: string; title: string; name: string; phone: string; caption: string; account: string };
export function AdForm({ ad, accounts, today, pre, who, mine = true }: { ad?: Ad; /** هو اللي مسجله */ mine?: boolean; who: 'staff' | 'other' | 'dab3' | 'khaled'; pre?: Prefill; accounts: { id: string; name: string }[]; today: string }) {
  const r = useRouter();
  const [st, set] = useState<{ busy?: boolean; err?: string; ok?: boolean }>({});
  const [act, setAct] = useState<File | null>(null);
  const [tr, setTr] = useState<File | null>(null);
  const [savedId, setSavedId] = useState(ad?.id ?? '');
  const [t, setT] = useState(ad?.transferred == null ? '' : String(ad.transferred));
  const [n, setN] = useState(ad ? String(ad.net) : '');
  const [whose, setWhose] = useState<AdFor | null>(ad?.for ?? null);
  const own = whose === 'dab3' || whose === 'khaled'; // صافي بس، من غير محول
  const choices: AdFor[] = who === 'staff' ? ['main', 'menna', 'dab3', 'khaled'] : who === 'other' ? ['main', 'menna'] : who === 'dab3' && mine ? ['main', 'menna', 'dab3', 'khaled'] : ['main', 'menna', who]; // إعلان زميله ميتحوّلش برايفت
  const tv = parseAmount(t), nv = parseAmount(n);
  return (
    <form className="card stack" style={{ maxWidth: 720 }} onChange={() => st.ok && set({})} onSubmit={async (e) => {
      e.preventDefault();
      const f = new FormData(e.currentTarget);
      if (savedId) f.set('id', savedId);
      set({ busy: true });
      try {
        const s = await saveAd(f);
        if (s.error || !s.id) return set({ err: s.error ?? 'محفظش. جرب تاني.' });
        setSavedId(s.id); // لو الصورة فشلت، الحفظ التاني يعدّل نفس الإعلان بدل ما يكرره
        if (act) { await sendShot('activation', s.id, act); setAct(null); }
        if (tr && !own) { await sendShot('transfer', s.id, tr); setTr(null); }
        if (ad) { set({ ok: true }); r.refresh(); } else r.push(`/app/ads/${s.id}`);
      } catch (x: any) { set({ err: x?.message?.includes('الصورة') || x?.message?.includes('اسكرين') ? `الإعلان اتحفظ، بس ${x.message}` : 'محفظش. اتأكد من النت وجرب تاني.' }); }
    }}>
      {pre && <><input type="hidden" name="campaign" value={pre.campaign} /><p className="alert k">هيتربط بحملة: <bdi>{pre.title}</bdi></p></>}
      <label className="field"><span>الإعلان ده لمين؟</span><select className="input" name="for" value={whose && whose !== 'client' ? whose : ''} onChange={(e) => setWhose(e.target.value as AdFor)} required={!ad}>
        <option value="" disabled>اختار</option>{choices.map((k) => <option key={k} value={k}>{FOR[k]}</option>)}</select>
        {own && <small>اكتب الصافي بس. مش هيدخل في حسابات الشركة، ومش هيشوفه غير {whose === 'dab3' ? 'ضبع' : 'خالد'} واللي سجله.</small>}</label>
      {!own && <label className="field"><span>رقم التفعيلة</span><input className="input" name="activation" inputMode="numeric" defaultValue={ad?.number ?? ''} required maxLength={7} autoComplete="off" /><small>كل إعلان له رقم لوحده</small></label>}
      <label className="field"><span>اسم الحملة</span><input className="input" name="name" defaultValue={ad?.name ?? pre?.name} required maxLength={200} /><small>زي ما هو على Ads Manager</small></label>
      <label className="field"><span>رقم تليفون العميل</span><input className="input ltr" name="client_phone" type="tel" inputMode="tel" placeholder="01" defaultValue={ad?.client_phone ?? pre?.phone ?? ''} required /><small>عشان يتابع إعلانه بيه</small></label>
      <label className="field"><span>كابشن الإعلان</span><textarea className="input" name="caption" defaultValue={ad?.caption ?? pre?.caption ?? ''} rows={3} /><small>انسخه من البوست زي ما هو. الموقع بيعرف بيه الحملة في الشيت.</small></label>
      <div className="field"><span>العميل</span><div className="seg" role="radiogroup" aria-label="العميل">
        <label><input type="radio" name="client_type" value="new" defaultChecked={ad?.client_type === 'new'} required />عميل جديد</label>
        <label><input type="radio" name="client_type" value="old" defaultChecked={ad?.client_type === 'old'} />عميل قديم</label></div></div>
      {ad ? <Links ad={ad} editable /> : <label className="field"><span>لينك البوست</span><input className="input ltr" name="post_url" inputMode="url" placeholder="https://" required /></label>}
      <div className="grid2">
        {!own && <label className="field"><span>محول كام</span><input className="input" name="transferred" inputMode="decimal" value={t} onChange={(e) => setT(e.target.value)} required /><small>اللي العميل دفعه كله</small></label>}
        <label className="field"><span>الصافي كام</span><input className="input" name="net" inputMode="decimal" value={n} onChange={(e) => setN(e.target.value)} required /><small>ميزانية الإعلان</small></label>
      </div>
      {!own && nv != null && tv != null && <p className={`alert ${tv >= nv ? 'k' : 'e'}`}>المكسب: <b>{money(tv - nv)}</b></p>}
      <div className="grid2">
        <label className="field"><span>عدد الأيام</span><input className="input" name="days" inputMode="numeric" defaultValue={ad?.days} required /></label>
        <label className="field"><span>بدأ يوم</span><input className="input" name="start_date" type="date" defaultValue={ad?.start_date ?? today} required /></label>
      </div>
      <label className="field"><span>الحساب الإعلاني</span><select className="input" name="ad_account_id" defaultValue={ad?.ad_account_id ?? pre?.account ?? ''} required>
        <option value="" disabled>اختار الحساب</option>{accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select></label>
      {!ad && <label className="field"><span>ملاحظات</span><textarea className="input" name="note" rows={2} maxLength={1000} placeholder="مثلًا: العميل باقي له 500" /><small>مش لازم. لو كتبت حاجة هتوصل {whose === 'dab3' ? 'لضبع يراجعها' : whose === 'khaled' ? 'لخالد يراجعها' : 'لضبع وخالد يراجعوها'}.</small></label>}
      {!ad && <div className="grid2"><Pick label="اسكرين التفعيل" file={act} onPick={setAct} />{!own && <Pick label="اسكرين التحويل" file={tr} onPick={setTr} />}</div>}
      {ad && ad.status !== 'done' && <label className="check"><input type="checkbox" name="stopped" defaultChecked={!!ad.stopped_on} />الإعلان وقف قبل ميعاده</label>}
      {ad?.status === 'done' && ad.stopped_on && <input type="hidden" name="stopped" value="on" />}
      {st.err && <p className="alert e" role="alert">{st.err}</p>}{st.ok && <p className="alert k" role="status">اتحفظ.</p>}
      <button className="btn p" disabled={st.busy}>{st.busy ? 'بيتحفظ…' : 'احفظ'}</button>
    </form>
  );
}
