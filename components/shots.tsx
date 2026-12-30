'use client';
import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import { Plus } from 'lucide-react';
import { usePaste } from './paste';

/** بنصغّر الصورة قبل الرفع: أسرع على الموبايل وبتوفر مساحة */
async function shrink(file: File): Promise<Blob> {
  const img = await createImageBitmap(file).catch(() => { throw new Error('الملف ده مش صورة. اختار اسكرين.'); });
  const k = Math.min(1, 1800 / Math.max(img.width, img.height));
  const c = document.createElement('canvas');
  c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
  c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
  const blob = await new Promise<Blob | null>((r) => c.toBlob(r, 'image/webp', 0.82));
  if (!blob) throw new Error('الصورة متقرتش. جرب صورة تانية.');
  return blob;
}
export async function sendShot(kind: string, target: string, file: File) {
  const f = new FormData();
  f.set('kind', kind); f.set('target', target); f.set('file', await shrink(file), 'shot');
  const r = await fetch('/api/files', { method: 'POST', body: f }).catch(() => null);
  if (!r?.ok) throw new Error((await r?.json().catch(() => null))?.error ?? 'الصورة متحفظتش. اتأكد من النت وجرب تاني.');
}

export function View({ id, label, className = 'shot' }: { id: string; label: string; className?: string }) {
  const d = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  return <>
    <button type="button" className={className} onClick={() => { setOpen(true); d.current?.showModal(); }} aria-label={`افتح اسكرين ${label}`}>
      <img src={`/api/files/${id}`} alt="" loading="lazy" /><span className="cap">{label}</span></button>
    <dialog ref={d} className="view" onClick={() => d.current?.close()}>{open && <img src={`/api/files/${id}`} alt={`اسكرين ${label}`} />}
      <button className="btn" style={{ width: '100%', marginTop: 10 }}>اقفل</button></dialog>
  </>;
}

const PasteTip = () => <small className="paste-tip">أو الصقها <bdi>Ctrl+V</bdi></small>;
/** خانة صورة بترفع على طول */
export function Drop({ kind, target, label, name = label }: { kind: string; target: string; label: string; name?: string }) {
  const r = useRouter();
  const [st, set] = useState<{ busy?: boolean; err?: string }>({});
  const send = async (file: File) => {
    set({ busy: true });
    try { await sendShot(kind, target, file); set({}); r.refresh(); } catch (x: any) { set({ err: x.message }); }
  };
  const box = usePaste({ name, target, auto: true }, send, st.busy);
  return (
    <div className="stack-s">
      <label ref={box} className="shot add">
        <span>{st.busy ? 'بيترفع…' : <><Plus size={18} style={{ display: 'block', margin: 'auto' }} />{label}<PasteTip /></>}</span>
        <input type="file" accept="image/*" disabled={st.busy} aria-label={name} onChange={(e) => {
          const file = e.target.files?.[0]; e.target.value = ''; if (file) send(file);
        }} />
      </label>
      {st.err && <span className="bad small" role="alert">{st.err}</span>}
    </div>
  );
}
/** خانة صورة جوه فورم، بتترفع مع الحفظ */
export function Pick({ label, file, onPick }: { label: string; file: File | null; onPick: (f: File | null) => void }) {
  const [url, setUrl] = useState('');
  const choose = (f: File | null) => { if (url) URL.revokeObjectURL(url); setUrl(f ? URL.createObjectURL(f) : ''); onPick(f); };
  const box = usePaste({ name: label, target: 'form', auto: false }, choose);
  return (
    <label ref={box} className="shot add" style={{ aspectRatio: '16/10' }}>
      {file && url ? <><img src={url} alt="" /><span className="cap">{label} · غيّرها</span></> : <span><Plus size={18} style={{ display: 'block', margin: 'auto' }} />{label}<PasteTip /></span>}
      <input type="file" accept="image/*" aria-label={label} onChange={(e) => { choose(e.target.files?.[0] ?? null); e.target.value = ''; }} />
    </label>
  );
}
