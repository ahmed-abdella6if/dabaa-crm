'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { Check, Trash2 } from 'lucide-react';
import { addNote, deleteNote, reviewNote } from '@/app/actions';
import type { Ad, PendingNote } from '@/lib/data';
import { timeLabel } from '@/lib/text';

/** خانة الملاحظات في الداشبورد: اللي لسه أنا مراجعتهاش */
export function NotesInbox({ notes }: { notes: PendingNote[] }) {
  const [busy, go] = useTransition();
  return <section className="card" id="notes"><h2>ملاحظات {notes.length > 0 && <span className="pill red">{notes.length}</span>}</h2>
    {notes.length ? <div className="list">{notes.map((n) => <div key={n.id} className="row between wrap">
      <div className="grow stack-s" style={{ minWidth: 220 }}><p className="b" style={{ overflowWrap: 'anywhere', whiteSpace: 'pre-wrap' }}>{n.body}</p>
        <p className="small muted"><Link href={`/app/ads/${n.ad_id}`} style={{ textDecoration: 'underline' }}>{n.ad_name}{n.number != null && <> · تفعيلة {n.number}</>}</Link> · {n.by} · {timeLabel(n.at)}{n.reviewed_by.length > 0 && ` · ${n.reviewed_by.join(' و')} راجعها`}</p></div>
      <button className="btn s" disabled={busy} onClick={() => go(() => reviewNote(n.id))}><Check size={18} />راجعتها</button></div>)}</div>
      : <p className="muted">مفيش ملاحظات مستنياك.</p>}</section>;
}

/** ملاحظات الإعلان نفسه، ومين راجعها */
export function AdNotes({ ad, me, editable }: { ad: Ad; me: { id: string; admin: boolean }; editable: boolean }) {
  const r = useRouter();
  const [v, setV] = useState(''), [err, setErr] = useState('');
  const [busy, go] = useTransition();
  const add = () => go(async () => {
    const s = await addNote(ad.id, v).catch(() => ({ error: 'محفظتش. اتأكد من النت وجرب تاني.' }));
    setErr(s.error ?? ''); if (!s.error) { setV(''); r.refresh(); }
  });
  if (!editable && !ad.notes.length) return null;
  return <section className="card stack"><h2 style={{ margin: 0 }}>ملاحظات</h2>
    {ad.notes.length > 0 && <div className="list">{ad.notes.map((n) => <div key={n.id} className="stack-s"><p style={{ overflowWrap: 'anywhere', whiteSpace: 'pre-wrap' }}>{n.body}</p>
      <div className="row between wrap small muted"><span>{n.by} · {timeLabel(n.at)}{n.reviews.length > 0 ? ` · راجعها ${n.reviews.map((x) => x.name).join(' و')}` : ' · لسه متراجعتش'}</span>
        {me.admin && n.by_id !== me.id && !n.reviews.some((x) => x.id === me.id) && <button className="btn s" disabled={busy} onClick={() => go(() => reviewNote(n.id))}><Check size={17} />راجعتها</button>}
        {n.by_id === me.id && !n.reviews.length && <button className="btn danger s" aria-label="امسح الملاحظة" disabled={busy} onClick={() => confirm('تمسح الملاحظة دي؟') && go(() => deleteNote(n.id))}><Trash2 size={16} /></button>}</div></div>)}</div>}
    {editable && <><textarea className="input" rows={2} maxLength={1000} placeholder="مثلًا: العميل باقي له 500" aria-label="ملاحظة جديدة" value={v} onChange={(e) => setV(e.target.value)} />
      <button className="btn" disabled={busy || !v.trim()} onClick={add}>{busy ? 'بيتحفظ…' : 'ضيف ملاحظة'}</button></>}
    {err && <p className="alert e" role="alert">{err}</p>}</section>;
}
