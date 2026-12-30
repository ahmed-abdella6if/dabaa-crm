'use client';
import { useEffect, useRef, useState } from 'react';
import { pastedImage, pickSlot, type SlotInfo } from '@/lib/paste';

type Slot = SlotInfo & { el: HTMLElement; take: (f: File) => void };
const slots = new Set<{ current: Slot | null }>();

/** بتسجّل خانة صورة عشان Ctrl+V يوصلها. off = بترفع دلوقتي */
export function usePaste(info: SlotInfo, take: (f: File) => void, off = false) {
  const el = useRef<HTMLLabelElement>(null), slot = useRef<Slot | null>(null);
  useEffect(() => { slot.current = off || !el.current ? null : { ...info, take, el: el.current }; });
  useEffect(() => { slots.add(slot); return () => { slots.delete(slot); }; }, []);
  return el;
}

/** بيسمع اللصق في كل الصفحات، ولو الصفحة فيها كذا خانة بيسأل الصورة دي بتاعة إيه */
export function PasteHost() {
  const d = useRef<HTMLDialogElement>(null);
  const [ask, setAsk] = useState<{ url: string; file: File; to: Slot[] } | null>(null);
  const [hint, setHint] = useState(false);
  useEffect(() => {
    let t: ReturnType<typeof setTimeout>;
    const on = (e: ClipboardEvent) => {
      const a = document.activeElement;
      const file = pastedImage(e.clipboardData, !!a?.matches('textarea, input:not([type=file], [type=radio], [type=checkbox])'));
      if (!file || d.current?.open) return;
      const top = [...document.querySelectorAll('dialog[open]')].at(-1);
      const list = [...slots].map((s) => s.current).filter((s): s is Slot => !!s && s.el.getClientRects().length > 0 && (!top || top.contains(s.el)))
        .sort((x, y) => (x.el.compareDocumentPosition(y.el) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1));
      const r = pickSlot(list, list.find((s) => s.el.matches(':hover')) ?? list.find((s) => s.el.querySelector('input:focus-visible')));
      if (!r) return;
      e.preventDefault();
      setHint(false);
      if (r === 'hint') { setHint(true); clearTimeout(t); t = setTimeout(() => setHint(false), 6000); return; }
      if ('go' in r) return r.go.take(file);
      setAsk({ url: URL.createObjectURL(file), file, to: r.ask });
      d.current?.showModal();
    };
    document.addEventListener('paste', on);
    return () => { document.removeEventListener('paste', on); clearTimeout(t); };
  }, []);
  return <>
    <dialog ref={d} onClose={() => { if (ask) URL.revokeObjectURL(ask.url); setAsk(null); }}>{ask && <div className="stack">
      <h2>الصورة دي إيه؟</h2>
      <img src={ask.url} alt="الصورة اللي لصقتها" style={{ maxHeight: '38dvh', margin: 'auto', borderRadius: 12 }} />
      <div className="row wrap">{ask.to.map((s) => <button key={s.name} type="button" className="btn grow" onClick={() => { s.take(ask.file); d.current?.close(); }}>{s.name}</button>)}</div>
      <button type="button" className="btn s" onClick={() => d.current?.close()}>إلغاء</button></div>}</dialog>
    {hint && <p className="alert k toast" role="status">في كذا خانة هنا. حط الماوس على خانة الصورة نفسها، وبعدين الصق.</p>}
  </>;
}
