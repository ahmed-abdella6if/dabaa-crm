'use client';
import { useActionState, useEffect, useRef, useState, useTransition } from 'react';
import { Copy, Download, Pencil, Plus } from 'lucide-react';
import { changePassword, newClaudeLink, saveAccount, saveStaff, saveWhatsapp, setAccountActive, setActive } from '@/app/actions';
import { siteOrigin } from '@/lib/text';

type Staff = { id: string; role: 'staff' | 'viewer'; name: string; slug: string; phone: string; sees_all: boolean; active: boolean };
const Msg = ({ s }: { s: { error?: string; ok?: string } }) => s.error ? <p className="alert e" role="alert">{s.error}</p> : s.ok ? <p className="alert k" role="status">{s.ok}</p> : null;

export function StaffForm({ m }: { m?: Staff }) {
  const d = useRef<HTMLDialogElement>(null);
  const [n, setN] = useState(0);
  return <>
    <button className={m ? 'btn s icon' : 'btn p'} aria-label={m ? `عدّل ${m.name}` : undefined} onClick={() => { setN(n + 1); d.current?.showModal(); }}>{m ? <Pencil size={17} /> : <><Plus size={20} />ضيف للفريق</>}</button>
    <dialog ref={d}>{n > 0 && <Inner key={n} m={m} close={() => d.current?.close()} />}</dialog>
  </>;
}
function Inner({ m, close }: { m?: Staff; close: () => void }) {
  const [s, act, busy] = useActionState(saveStaff, {});
  const [, go] = useTransition();
  const [slug, setSlug] = useState(m?.slug ?? '');
  const [role, setRole] = useState(m?.role ?? 'staff');
  useEffect(() => { if (s.ok) close(); }, [s]); // eslint-disable-line
  return (
    <form className="stack" onSubmit={(e) => { e.preventDefault(); const f = new FormData(e.currentTarget); go(() => act(f)); }}>
      <h2>{m ? `تعديل ${m.name}` : 'واحد جديد في الفريق'}</h2><input type="hidden" name="id" value={m?.id ?? ''} />
      <div className="field"><span>هيعمل إيه؟</span><div className="seg" role="radiogroup" aria-label="هيعمل إيه؟">
        <label><input type="radio" name="role" value="staff" checked={role === 'staff'} onChange={() => setRole('staff')} />موظف</label>
        <label><input type="radio" name="role" value="viewer" checked={role === 'viewer'} onChange={() => setRole('viewer')} />مشاهد</label></div>
        <small>{role === 'viewer' ? 'يشوف الإعلانات الشغالة وصرفها ونتايجها بس. ميضيفش ولا يعدّل ولا يوقف، وميشوفش المحول ولا الصافي ولا المكسب.' : 'يسجّل الإعلانات ويتابعها.'}</small></div>
      <label className="field"><span>الاسم</span><input className="input" name="name" defaultValue={m?.name} placeholder="منى" required /></label>
      <label className="field"><span>اسم اللينك بالإنجليزي</span><input className="input ltr" name="slug" value={slug} onChange={(e) => setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ''))} placeholder="mona" required />
        <small>هيدخل من: <bdi className="ltr">{typeof location === 'undefined' ? '' : siteOrigin(location.origin).replace(/^https?:\/\//, '')}/{slug || 'mona'}</bdi></small></label>
      <label className="field"><span>رقم التليفون</span><input className="input ltr" name="phone" type="tel" defaultValue={m?.phone} placeholder="01" required /><small>ده اللي هيدخل بيه</small></label>
      {role === 'staff' && <label className="check"><input type="checkbox" name="sees_all" defaultChecked={m?.sees_all ?? true} />يشوف ويعدّل إعلانات زمايله، مش بتاعته بس</label>}
      <Msg s={s} />
      <div className="row"><button className="btn p grow" disabled={busy}>{busy ? 'بيتحفظ…' : 'احفظ'}</button><button type="button" className="btn" onClick={close}>إلغاء</button></div>
    </form>
  );
}
export function CopyLink({ path, label = 'انسخ اللينك' }: { path: string; label?: string }) {
  const [ok, set] = useState(false);
  return <button className="btn s" onClick={async () => { await navigator.clipboard.writeText(siteOrigin(location.origin) + path); set(true); setTimeout(() => set(false), 2000); }}><Copy size={17} />{ok ? 'اتنسخ' : label}</button>;
}
export function Toggle({ id, active, what }: { id: string; active: boolean; what: 'staff' | 'account' }) {
  const [busy, go] = useTransition();
  return <button className={`btn s ${active ? 'danger' : ''}`} disabled={busy} onClick={() => go(() => (what === 'staff' ? setActive : setAccountActive)(id, !active))}>{active ? 'وقّفه' : 'شغّله'}</button>;
}
export function AccountForm() {
  const [s, act, busy] = useActionState(saveAccount, {});
  return <form action={act} className="stack-s"><div className="row"><input className="input grow" name="name" placeholder="اسم الحساب على ميتا" aria-label="اسم الحساب الإعلاني" required /><button className="btn" disabled={busy}>ضيف</button></div><Msg s={s} /></form>;
}
export function Whatsapp({ value }: { value: string | null }) {
  const [s, act, busy] = useActionState(saveWhatsapp, {});
  const [, go] = useTransition();
  return <form className="stack-s" onSubmit={(e) => { e.preventDefault(); const f = new FormData(e.currentTarget); go(() => act(f)); }}><div className="row"><input className="input ltr grow" name="whatsapp" type="tel" inputMode="tel" placeholder="01" defaultValue={value ?? ''} aria-label="رقم واتساب الشركة" /><button className="btn" disabled={busy}>احفظ</button></div><Msg s={s} /></form>;
}
export function ClaudeLink({ exists }: { exists: boolean }) {
  const [path, set] = useState('');
  const [busy, go] = useTransition();
  return (
    <div className="stack">
      {path ? <><p className="alert k">اللينك جاهز. انسخه دلوقتي لأنه مش هيظهر تاني، ومتبعتوش لحد.</p><CopyLink path={path} label="انسخ لينك كلود" /></>
        : <button className="btn" disabled={busy} onClick={() => (!exists || confirm('اللينك القديم هيقف وهتحتاج تغيره في كلود. تكمل؟')) && go(async () => set(await newClaudeLink()))}>{exists ? 'اعمل لينك جديد' : 'اعمل لينك كلود'}</button>}
    </div>
  );
}
export function Password() {
  const [s, act, busy] = useActionState(changePassword, {});
  return <form action={act} className="stack">
    <label className="field"><span>الباسورد القديم</span><input className="input ltr" type="password" name="old" autoComplete="current-password" required /></label>
    <label className="field"><span>الباسورد الجديد</span><input className="input ltr" type="password" name="next" autoComplete="new-password" minLength={10} required /><small>10 حروف أو أكتر</small></label>
    <Msg s={s} /><button className="btn" disabled={busy}>غيّر الباسورد</button></form>;
}
export function ShotsExport({ month, label }: { month: string; label: string }) {
  const [st, set] = useState('');
  return <button className="btn s" disabled={!!st && !st.startsWith('حصل')} onClick={async () => {
    try {
      set('بيجهز…');
      const list: { id: string; name: string }[] = await fetch(`/api/export?shots=${month}`).then((r) => { if (!r.ok) throw 0; return r.json(); });
      const { zipSync } = await import('fflate');
      const files: Record<string, Uint8Array> = {};
      for (let i = 0; i < list.length; i++) {
        set(`${i + 1} من ${list.length}`);
        const r = await fetch(`/api/files/${list[i].id}`); if (!r.ok) throw 0;
        files[list[i].name] = new Uint8Array(await r.arrayBuffer());
      }
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([zipSync(files, { level: 0 }) as Uint8Array<ArrayBuffer>])); a.download = `aldab3-screens-${month}.zip`; a.click();
      set('');
    } catch { set('حصلت مشكلة، جرب تاني'); }
  }}><Download size={17} />{st || label}</button>;
}
