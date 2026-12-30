'use client';
import { useActionState, useRef, useTransition } from 'react';
import { Trash2, Upload } from 'lucide-react';
import { clearPrivateSheet, uploadPrivateSheet } from '@/app/actions';

export function PrivateUpload() {
  const [s, act, busy] = useActionState(uploadPrivateSheet, {});
  const form = useRef<HTMLFormElement>(null);
  return (
    <form ref={form} action={act} className="stack-s">
      <label className="btn" style={{ position: 'relative', opacity: busy ? 0.6 : 1 }}><Upload size={20} />{busy ? 'بيتقري…' : 'ارفع شيت البرايفت'}
        <input type="file" name="file" accept=".csv,.xlsx" disabled={busy} onChange={(e) => e.target.files?.length && form.current?.requestSubmit()} style={{ position: 'absolute', inset: 0, opacity: 0, fontSize: 0, cursor: 'pointer' }} aria-label="ارفع شيت البرايفت" /></label>
      {s.error && <p className="alert e" role="alert">{s.error}</p>}{s.ok && <p className="alert k" role="status">{s.ok}</p>}
    </form>
  );
}
export function ClearPrivate() {
  const [busy, go] = useTransition();
  return <button type="button" className="btn s danger" disabled={busy} onClick={() => confirm('تمسح كل حملات شيت البرايفت من هنا؟ الإعلانات والتحويلات اللي كتبتها بإيدك مش هتتمسح.') && go(() => clearPrivateSheet())}><Trash2 size={17} />امسح حملات الشيت</button>;
}
