import { requireAdmin, run } from '@/lib/auth';
import { entries, type Entry } from '@/lib/data';
import type { Q } from '@/lib/db';
import { cairoToday, dayLabel } from '@/lib/text';
import { Empty, Period, readMonth, type SP } from './bits';
import { DeleteEntry, EntryButton, type Field } from './entries';

type Kind = 'ours' | 'obligations' | 'savings' | 'private';
/** نفس الشكل للصفحات الأربعة: أرقام فوق، وقايمة تحت */
export async function EntryPage<X>({ kind, path, title, note, add, empty, fields, shot, sp, extra, stats, line, side }: {
  kind: Kind; path: string; title: string; note?: string; add: string; empty: string; fields: (e?: Entry) => Field[]; shot?: string; sp: SP;
  extra?: (q: Q, month: string | null) => Promise<X>; stats: (rows: Entry[], x: X) => [string, string][]; line: (e: Entry) => React.ReactNode; side?: (rows: Entry[], x: X) => React.ReactNode;
}) {
  await requireAdmin();
  const month = readMonth((await sp).m), today = cairoToday();
  const { rows, x } = await run(async (q) => ({ rows: await entries(q, kind, month), x: (extra ? await extra(q, month) : undefined) as X }));
  const st = stats(rows, x);
  return <>
    <div className="top"><div><h1>{title}</h1>{note && <p className="muted small">{note}</p>}</div><EntryButton kind={kind} title={add} fields={fields()} today={today} shot={shot} /></div>
    <div className="stack" style={{ gap: 18 }}>
      <Period base={path} month={month} />
      <section className="hero" style={{ gridTemplateColumns: 'minmax(0,1fr)' }}><dl className="tiles">{st.map(([l, v], i) => <div key={l}><dt>{l}</dt><dd style={{ fontSize: 34, color: i === st.length - 1 ? 'var(--yellow)' : undefined }}>{v}</dd></div>)}</dl></section>
      <div className={side ? 'cols' : ''}>
        <section className="card">{rows.length ? <div className="list">{rows.map((e) => <div key={e.id} className="row"><div className="grow"><p className="b" style={{ overflowWrap: 'anywhere' }}>{e.name}</p><span className="small muted">{dayLabel(e.date)}</span></div>{line(e)}
          <EntryButton kind={kind} title={add} fields={fields(e)} today={today} shot={shot} value={e} /><DeleteEntry kind={kind} id={e.id} name={e.name} /></div>)}</div> : <Empty>{empty}</Empty>}</section>
        {side && <section className="card">{side(rows, x)}</section>}
      </div>
    </div>
  </>;
}
export const sum = (r: Entry[], k: string) => r.reduce((s, e) => s + (e[k] ?? 0), 0);
export const Lines = ({ title, rows }: { title: string; rows: [string, string][] }) => <><h2>{title}</h2><div className="list" style={{ marginTop: 14 }}>{rows.map(([l, v]) => <div key={l} className="row between"><span>{l}</span><b>{v}</b></div>)}</div></>;
