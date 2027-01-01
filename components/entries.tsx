'use client';
import { useActionState, useEffect, useRef, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { deleteEntry, saveEntry } from '@/app/actions';
import type { State } from '@/lib/ops';
import { Pick, sendShot } from './shots';

export type Field = { name: string; label: string; money?: boolean; /** بيظهر تحت التاريخ */ date?: boolean; required?: boolean; hint?: string; options?: [string, string][]; suggest?: string[]; lock?: boolean };
type P = { kind: string; title: string; fields: Field[]; today: string; shot?: string; value?: Record<string, any>; soft?: boolean };

export function EntryButton(p: P) {
  const d = useRef<HTMLDialogElement>(null);
  const [n, setN] = useState(0);
  return <>
    <button className={p.value ? 'btn s icon' : p.soft ? 'btn' : 'btn p'} aria-label={p.value ? `عدّل ${p.value.name}` : undefined} onClick={() => { setN(n + 1); d.current?.showModal(); }}>
      {p.value ? <Pencil size={17} /> : <><Plus size={20} />{p.title}</>}</button>
    <dialog ref={d}>{n > 0 && <Form key={n} {...p} close={() => d.current?.close()} />}</dialog>
  </>;
}
function Form({ kind, title, fields, today, shot, value, close }: P & { close: () => void }) {
  const r = useRouter();
  const [file, setFile] = useState<File | null>(null);
  const saved = useRef<string>(value?.id ?? '');
  const [s, act, busy] = useActionState(async (prev: State, f: FormData): Promise<State> => {
    if (saved.current) f.set('id', saved.current);
    const x = await saveEntry(prev, f);
    if (x.error || !x.id) return x;
    saved.current = x.id;
    if (file) try { await sendShot('private', x.id, file); } catch (e: any) { return { error: `المبلغ اتحفظ، بس ${e.message}` }; }
    return x;
  }, {});
  useEffect(() => { if (s.ok) { close(); r.refresh(); } }, [s]); // eslint-disable-line
  // onSubmit عشان لو فيه غلط الخانات متتمسحش
  const [, go] = useTransition();
  return (
    <form className="stack" onSubmit={(e) => { e.preventDefault(); const f = new FormData(e.currentTarget); go(() => act(f)); }}>
      <h2>{value ? 'تعديل' : title}</h2><input type="hidden" name="kind" value={kind} />
      {fields.filter((f) => !f.date).map((f) => <label key={f.name} className="field"><span>{f.label}</span>
        {f.options ? <select className="input" name={f.name} defaultValue={value?.[f.name] ?? f.options[0][0]}>{f.options.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select>
          : <input className="input" name={f.name} defaultValue={value?.[f.name] ?? ''} inputMode={f.money ? 'decimal' : undefined} required={f.required} readOnly={f.lock} list={f.suggest ? `s-${f.name}` : undefined} />}
        {f.suggest && <datalist id={`s-${f.name}`}>{f.suggest.map((x) => <option key={x} value={x} />)}</datalist>}
        {f.hint && <small>{f.hint}</small>}</label>)}
      <label className="field"><span>{fields.some((f) => f.date) ? 'بدأ يوم' : 'التاريخ'}</span><input className="input" type="date" name="date" defaultValue={value?.date ?? today} required /></label>
      {fields.filter((f) => f.date).map((f) => <label key={f.name} className="field"><span>{f.label}</span><input className="input" type="date" name={f.name} defaultValue={value?.[f.name] ?? ''} required={f.required} />{f.hint && <small>{f.hint}</small>}</label>)}
      {shot && <Pick label={value?.shot ? `غيّر ${shot}` : shot} file={file} onPick={setFile} />}
      {s.error && <p className="alert e" role="alert">{s.error}</p>}
      <div className="row"><button className="btn p grow" disabled={busy}>{busy ? 'بيتحفظ…' : 'احفظ'}</button><button type="button" className="btn" onClick={close}>إلغاء</button></div>
    </form>
  );
}
export function DeleteEntry({ kind, id, name }: { kind: string; id: string; name: string }) {
  const [busy, go] = useTransition();
  return <button className="btn s icon danger" aria-label={`امسح ${name}`} disabled={busy} onClick={() => confirm(`تمسح "${name}"؟`) && go(() => deleteEntry(kind, id))}><Trash2 size={17} /></button>;
}
