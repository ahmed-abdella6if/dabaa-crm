'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useRef, useState, useTransition } from 'react';
import { Check, Circle, Copy, MessageCircle, Pencil, Trash2 } from 'lucide-react';
import { deleteAd, finishAd, saveAd, toggleReview } from '@/app/actions';
import type { Ad } from '@/lib/data';
import { dayLabel, days, money, parseAmount, waPhone } from '@/lib/text';
import { Drop, Pick, sendShot, View } from './shots';

type Me = { id: string; admin: boolean };
type Admins = { id: string; name: string }[];

export function Status({ ad }: { ad: Ad }) {
  if (ad.status === 'active') return <span className="pill active">نشط · باقي {days(ad.remaining)} من {ad.days}</span>;
  if (ad.status === 'waiting') return <span className="pill waiting">منتظر اسكرين السحب</span>;
  return <span className="pill">خالص</span>;
}
export function Figs({ ad }: { ad: Ad }) {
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
    <div className="row wrap">{admins.map((a) => {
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
  return (
    <div className="shots">{SHOTS.map(([k, t]) => {
      const s = ad.shots.find((x) => x.kind === k);
      return <div key={k} className="stack-s">{s ? <View id={s.id} label={t} /> : editable && !(k === 'withdrawal' && ad.status !== 'done') ? <Drop kind={k} target={ad.id} label={`ضيف ${t}`} /> : <div className="shot muted" style={{ cursor: 'default' }}>{k === 'withdrawal' ? 'السحب لما يخلص' : `مفيش ${t}`}</div>}
        {s && replace && editable && <Drop kind={k} target={ad.id} label="غيّرها" />}</div>;
    })}</div>
  );
}
export function Finish({ ad }: { ad: Ad }) {
  const r = useRouter();
  const d = useRef<HTMLDialogElement>(null);
  const [spend, setSpend] = useState(ad.spend == null ? '' : String(ad.spend));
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
      <label className="field"><span>الإعلان صرف كام؟</span><input className="input" inputMode="decimal" value={spend} onChange={(e) => setSpend(e.target.value)} required />
        <small>الصافي {money(ad.net)}. أي زيادة بتتخصم من المكسب.</small></label>
      {st.err && <p className="alert e" role="alert">{st.err}</p>}
      <div className="row"><button className="btn p grow" disabled={st.busy}>{st.busy ? 'بيتحفظ…' : 'خلّص الإعلان'}</button>
        <button type="button" className="btn" onClick={() => d.current?.close()}>إلغاء</button></div>
    </form></dialog>
  </>;
}
export function ClientLink({ phone }: { phone: string }) {
  const [ok, set] = useState(false);
  const text = () => `أهلًا، ده لينك متابعة إعلانك:\n${location.origin}\nاكتب رقم تليفونك ${phone} وهتشوف إعلانك جاب كام نتيجة وفاضله كام يوم.`;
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
  const mine = me.admin || ad.created_by === me.id;
  return (
    <article className="card ad">
      <div className="row between wrap"><Status ad={ad} /><span className={`pill ${ad.client_type === 'new' ? 'new' : ''}`}>{ad.client_type === 'new' ? 'عميل جديد' : 'عميل قديم'}</span></div>
      <div><h3><Link href={`/app/ads/${ad.id}`}>{ad.name}</Link></h3>
        <p className="muted small">تفعيلة {ad.number} · {dayLabel(ad.start_date)}{ad.account_name && <> · <bdi>{ad.account_name}</bdi></>} · {ad.created_by_name}</p></div>
      <Shots ad={ad} editable={mine} />
      <Figs ad={ad} />
      <Reviews ad={ad} me={me} admins={admins} />
      <div className="row">{mine && ad.status !== 'done' && <Finish ad={ad} />}
        <Link className="btn s grow" href={`/app/ads/${ad.id}`}><Pencil size={17} />{mine ? 'عدّل' : 'افتح'}</Link></div>
    </article>
  );
}

export type Prefill = { campaign: string; title: string; name: string; phone: string; caption: string; account: string };
export function AdForm({ ad, accounts, today, pre }: { ad?: Ad; pre?: Prefill; accounts: { id: string; name: string }[]; today: string }) {
  const r = useRouter();
  const [st, set] = useState<{ busy?: boolean; err?: string; ok?: boolean }>({});
  const [act, setAct] = useState<File | null>(null);
  const [tr, setTr] = useState<File | null>(null);
  const [savedId, setSavedId] = useState(ad?.id ?? '');
  const [t, setT] = useState(ad?.transferred == null ? '' : String(ad.transferred));
  const [n, setN] = useState(ad ? String(ad.net) : '');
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
        if (tr) { await sendShot('transfer', s.id, tr); setTr(null); }
        if (ad) { set({ ok: true }); r.refresh(); } else r.push(`/app/ads/${s.id}`);
      } catch (x: any) { set({ err: x?.message?.includes('الصورة') || x?.message?.includes('اسكرين') ? `الإعلان اتحفظ، بس ${x.message}` : 'محفظش. اتأكد من النت وجرب تاني.' }); }
    }}>
      {pre && <><input type="hidden" name="campaign" value={pre.campaign} /><p className="alert k">هيتربط بحملة: <bdi>{pre.title}</bdi></p></>}
      <label className="field"><span>اسم الحملة</span><input className="input" name="name" defaultValue={ad?.name ?? pre?.name} required maxLength={200} /><small>زي ما هو على Ads Manager</small></label>
      <label className="field"><span>رقم تليفون العميل</span><input className="input ltr" name="client_phone" type="tel" inputMode="tel" placeholder="01" defaultValue={ad?.client_phone ?? pre?.phone ?? ''} /><small>عشان يتابع إعلانه بيه</small></label>
      <label className="field"><span>كابشن الإعلان</span><textarea className="input" name="caption" defaultValue={ad?.caption ?? pre?.caption ?? ''} rows={3} /><small>انسخه من البوست زي ما هو. الموقع بيعرف بيه الحملة في الشيت.</small></label>
      <div className="field"><span>العميل</span><div className="seg" role="radiogroup" aria-label="العميل">
        <label><input type="radio" name="client_type" value="new" defaultChecked={ad?.client_type === 'new'} required />عميل جديد</label>
        <label><input type="radio" name="client_type" value="old" defaultChecked={ad?.client_type === 'old'} />عميل قديم</label></div></div>
      <div className="grid2">
        <label className="field"><span>محول كام</span><input className="input" name="transferred" inputMode="decimal" value={t} onChange={(e) => setT(e.target.value)} /><small>سيبه فاضي لو محولش</small></label>
        <label className="field"><span>الصافي كام</span><input className="input" name="net" inputMode="decimal" value={n} onChange={(e) => setN(e.target.value)} required /><small>ميزانية الإعلان</small></label>
      </div>
      {nv != null && <p className={`alert ${tv == null ? 'e' : tv >= nv ? 'k' : 'e'}`}>{tv == null ? 'العميل لسه محولش، والمكسب مش هيتحسب.' : <>المكسب: <b>{money(tv - nv)}</b></>}</p>}
      <div className="grid2">
        <label className="field"><span>عدد الأيام</span><input className="input" name="days" inputMode="numeric" defaultValue={ad?.days} required /></label>
        <label className="field"><span>بدأ يوم</span><input className="input" name="start_date" type="date" defaultValue={ad?.start_date ?? today} required /></label>
      </div>
      <label className="field"><span>الحساب الإعلاني</span><select className="input" name="ad_account_id" defaultValue={ad?.ad_account_id ?? pre?.account ?? ''} required>
        <option value="" disabled>اختار الحساب</option>{accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select></label>
      {!ad && <div className="grid2"><Pick label="اسكرين التفعيل" file={act} onPick={setAct} /><Pick label="اسكرين التحويل" file={tr} onPick={setTr} /></div>}
      {ad && ad.status !== 'done' && <label className="check"><input type="checkbox" name="stopped" defaultChecked={!!ad.stopped_on} />الإعلان وقف قبل ميعاده</label>}
      {ad?.status === 'done' && ad.stopped_on && <input type="hidden" name="stopped" value="on" />}
      {st.err && <p className="alert e" role="alert">{st.err}</p>}{st.ok && <p className="alert k" role="status">اتحفظ.</p>}
      <button className="btn p" disabled={st.busy}>{st.busy ? 'بيتحفظ…' : 'احفظ'}</button>
    </form>
  );
}
