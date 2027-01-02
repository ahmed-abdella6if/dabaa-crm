'use client';
import { useActionState, useRef, useState, useTransition } from 'react';
import { Upload } from 'lucide-react';
import { Pencil } from 'lucide-react';
import { fixCampaignPhone, linkCampaign, uploadSheet } from '@/app/actions';

export function SheetUpload({ accounts, action = uploadSheet, label = 'ارفع شيت Ads Manager' }: { accounts: { id: string; name: string }[]; action?: typeof uploadSheet; label?: string }) {
  const [s, act, busy] = useActionState(action, {});
  const [acc, setAcc] = useState(accounts.length === 1 ? accounts[0].id : '');
  const form = useRef<HTMLFormElement>(null);
  const [, go] = useTransition();
  return (
    <form ref={form} onSubmit={(e) => e.preventDefault()} className="stack">
      <label className="field"><span>الحساب الإعلاني</span><select className="input" name="ad_account_id" value={acc} onChange={(e) => setAcc(e.target.value)}>
        <option value="" disabled>اختار الحساب</option>{accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select></label>
      <label className="btn p" style={{ position: 'relative', opacity: !acc || busy ? 0.6 : 1 }}><Upload size={20} />{busy ? 'بيتقري…' : label}
        <input type="file" name="file" accept=".csv,.xlsx" disabled={!acc || busy} onChange={(e) => {
          if (!e.target.files?.length) return;
          const f = new FormData(form.current!); e.target.value = '';
          go(() => act(f)); // مش من action الفورم: كانت بترجّع خانة الحساب فاضية وهو لسه محفوظ
        }} style={{ position: 'absolute', inset: 0, opacity: 0, fontSize: 0, cursor: 'pointer' }} aria-label={label} /></label>
      {s.error && <p className="alert e" role="alert">{s.error}</p>}{s.ok && <p className="alert k" role="status">{s.ok}</p>}
    </form>
  );
}
export const SheetHelp = () => <details><summary>أطلّع الشيت إزاي؟</summary><ol style={{ margin: 0, paddingInlineStart: 20 }}><li>افتح Ads Manager من كمبيوتر، تبويب Campaigns.</li><li>اكتب رقم العميل في اسم كل حملة.</li><li>خلي المدة Maximum.</li><li>اعمل Export بصيغة ‎.csv أو ‎.xlsx.</li><li>اديه لكلود، أو ارفعه هنا.</li></ol></details>;

export function LinkSelect({ id, ads, value = '', name }: { id: string; ads: { id: string; label: string }[]; value?: string; name: string }) {
  const [busy, go] = useTransition();
  return (
    <select className="input" value={value} disabled={busy} aria-label={`حملة ${name} بتاعة مين؟`} onChange={(e) => { const v = e.target.value; go(async () => { await linkCampaign(id, v); }); }}>
      <option value="" disabled>بتاعة مين؟</option><option value="ours">إعلاناتنا</option><option value="private">البرايفت بتاعي</option>
      <optgroup label="إعلانات العملاء">{ads.map((a) => <option key={a.id} value={a.id}>{a.label}</option>)}</optgroup>
    </select>
  );
}

/** رقم العميل على الحملة، وتصليحه من هنا على طول */
export function CampaignPhone({ id, name, phone, bad, fixed }: { id: string; name: string; phone: string | null; bad: boolean; fixed: boolean }) {
  const [open, setOpen] = useState(false);
  const [err, setErr] = useState('');
  const [ok, setOk] = useState('');
  const [busy, go] = useTransition();
  if (!open) return (
    <div className="row wrap">
      {phone ? <span className="pill active">العميل بيتابع بـ <bdi className="ltr">{phone}</bdi>{fixed && ' · متصلح من هنا'}</span>
        : <span className="pill red">{bad ? 'الرقم اللي في الاسم مش مظبوط' : 'من غير رقم عميل'}</span>}
      <button type="button" className="btn s" onClick={() => setOpen(true)}><Pencil size={16} />{phone || bad ? 'صلّح الرقم' : 'ضيف الرقم'}</button>
      {ok && <span className="good small" role="status">{ok}</span>}
    </div>
  );
  return (
    <form className="stack-s" onSubmit={(e) => { e.preventDefault(); const v = String(new FormData(e.currentTarget).get('phone')); go(async () => { const s = await fixCampaignPhone(id, v); if (s.error) setErr(s.error); else { setErr(''); setOk(s.ok ?? ''); setOpen(false); } }); }}>
      <div className="row"><input className="input ltr grow" name="phone" type="tel" inputMode="tel" placeholder="01" defaultValue={phone ?? ''} aria-label={`رقم عميل حملة ${name}`} autoFocus required />
        <button className="btn p" disabled={busy}>{busy ? 'ثواني…' : 'احفظ'}</button><button type="button" className="btn" onClick={() => { setErr(''); setOpen(false); }}>إلغاء</button></div>
      {err && <span className="bad small" role="alert">{err}</span>}
    </form>
  );
}
