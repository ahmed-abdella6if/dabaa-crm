'use client';
import { useActionState, useRef, useState, useTransition } from 'react';
import { Trash2, Upload } from 'lucide-react';
import { clearPrivateSheet, uploadPrivateSheet } from '@/app/actions';

const NEW = '+';
export function PrivateUpload({ accounts }: { accounts: string[] }) {
  const [pick, setPick] = useState(accounts.length ? '' : NEW), [own, setOwn] = useState('');
  const acc = pick === NEW ? own.trim() : pick;
  const [s, act, busy] = useActionState(uploadPrivateSheet, {});
  const form = useRef<HTMLFormElement>(null);
  const [, go] = useTransition();
  return (
    <form ref={form} onSubmit={(e) => e.preventDefault()} className="stack-s">
      <input type="hidden" name="account" value={acc} />
      <label className="field"><span>الحساب الإعلاني</span><select className="input" value={pick} onChange={(e) => setPick(e.target.value)}>
        <option value="" disabled>اختار الحساب</option>{accounts.map((a) => <option key={a} value={a}>{a}</option>)}<option value={NEW}>حساب تاني…</option></select></label>
      {pick === NEW && <label className="field"><span>اسم الحساب</span><input className="input" value={own} onChange={(e) => setOwn(e.target.value)} maxLength={100} /></label>}
      <label className="btn" style={{ position: 'relative', opacity: !acc || busy ? 0.6 : 1 }}><Upload size={20} />{busy ? 'بيتقري…' : 'ارفع شيت البرايفت'}
        <input type="file" name="file" accept=".csv,.xlsx" disabled={!acc || busy} onChange={(e) => {
          if (!e.target.files?.length) return;
          const f = new FormData(form.current!); e.target.value = '';
          go(() => act(f)); // مش من action الفورم: كانت بترجّع خانة الحساب فاضية وهو لسه محفوظ
        }} style={{ position: 'absolute', inset: 0, opacity: 0, fontSize: 0, cursor: 'pointer' }} aria-label="ارفع شيت البرايفت" /></label>
      {s.error && <p className="alert e" role="alert">{s.error}</p>}{s.ok && <p className="alert k" role="status">{s.ok}</p>}
    </form>
  );
}
export function ClearPrivate() {
  const [busy, go] = useTransition();
  return <button type="button" className="btn s danger" disabled={busy} onClick={() => confirm('تمسح كل حملات شيت البرايفت من هنا؟ الإعلانات والتحويلات اللي كتبتها بإيدك مش هتتمسح.') && go(() => clearPrivateSheet())}><Trash2 size={17} />امسح حملات الشيت</button>;
}
