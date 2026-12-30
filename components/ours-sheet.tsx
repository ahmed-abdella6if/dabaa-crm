'use client';
import { useActionState } from 'react';
import { addOurs, uploadOursSheet } from '@/app/actions';
import { SheetUpload } from './spend';

export const OursUpload = ({ accounts }: { accounts: { id: string; name: string }[] }) => <SheetUpload accounts={accounts} action={uploadOursSheet} label="ارفع شيت إعلاناتنا" />;
export function OursAccountForm() {
  const [s, act, busy] = useActionState(addOurs, {});
  return <form action={act} className="stack-s"><div className="row"><input className="input grow" name="name" placeholder="اسم الحساب على ميتا" aria-label="اسم حساب إعلاناتنا" required /><button className="btn" disabled={busy}>ضيف</button></div>
    {s.error && <p className="alert e" role="alert">{s.error}</p>}{s.ok && <p className="alert k" role="status">{s.ok}</p>}</form>;
}
