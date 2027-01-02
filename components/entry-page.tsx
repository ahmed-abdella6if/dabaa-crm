import { requireAdmin, run } from '@/lib/auth';
import { entries, privateEntries, type Entry } from '@/lib/data';
import type { Q } from '@/lib/db';
import { cairoToday, dayLabel, days } from '@/lib/text';
import { Empty, Period, readMonth, type SP } from './bits';
import { DeleteEntry, EntryButton, type Field } from './entries';

/** قايمة تانية على نفس الصفحة، زي تحويلات ضبع */
type Second = { main: string; title: string; note?: (rows: Entry[]) => string; add?: string; empty: string; fields?: Field[]; is: (e: Entry) => boolean; line: (e: Entry) => React.ReactNode };
type Kind = 'ours' | 'obligations' | 'savings' | 'private';
/** نفس الشكل للصفحات الأربعة: أرقام فوق، وقايمة تحت */
export async function EntryPage<X>({ kind, path, title, note, add, empty, fields, shot, sp, extra, stats, line, side, second }: {
  kind: Kind; path: string; title: string; note?: string; add: string; empty: string; fields: (e?: Entry) => Field[]; shot?: string; sp: SP;
  extra?: (q: Q, month: string | null) => Promise<X>; stats: (rows: Entry[], x: X) => [string, string][]; line: (e: Entry) => React.ReactNode; side?: (rows: Entry[], x: X) => React.ReactNode; second?: Second;
}) {
  await requireAdmin();
  const month = readMonth((await sp).m), today = cairoToday();
  const { rows, x } = await run(async (q) => ({ rows: kind === 'private' ? await privateEntries(q, month) : await entries(q, kind, month), x: (extra ? await extra(q, month) : undefined) as X }));
  const st = stats(rows, x);
  const list = (rs: Entry[], t: string, fs: (e: Entry) => Field[], ln: (e: Entry) => React.ReactNode, none: string) => rs.length ? <div className="list">{rs.map((e) => <div key={e.id} className="row"><div className="grow"><p className="b" style={{ overflowWrap: 'anywhere' }}>{e.name}</p><span className="small muted">{dayLabel(e.date)}{e.ends_on && <> · {days(e.days)} · {e.ends_on <= today ? 'انتهى' : 'ينتهي'} {dayLabel(e.ends_on)}</>}{e.campaign_name && <><br />الحملة: <bdi>{e.campaign_name}</bdi></>}</span></div>{ln(e)}
    {!e.auto && <><EntryButton kind={kind} title={t} fields={fs(e)} today={today} shot={shot} value={e} /><DeleteEntry kind={kind} id={e.id} name={e.name} /></>}</div>)}</div> : <Empty>{none}</Empty>;
  const main = <section className="card">{second && <h2>{second.main}</h2>}{list(second ? rows.filter((e) => !second.is(e)) : rows, add, fields, line, empty)}</section>;
  return <>
    <div className="top"><div><h1>{title}</h1>{note && <p className="muted small">{note}</p>}</div><div className="row wrap"><EntryButton kind={kind} title={add} fields={fields()} today={today} shot={shot} />{second?.add && <EntryButton soft kind={kind} title={second.add} fields={second.fields!} today={today} shot={shot} />}</div></div>
    <div className="stack" style={{ gap: 18 }}>
      <Period base={path} month={month} />
      <section className="hero" style={{ gridTemplateColumns: 'minmax(0,1fr)' }}><dl className="tiles" style={st.length > 3 ? { gridTemplateColumns: 'repeat(auto-fit,minmax(130px,1fr))' } : undefined}>{st.map(([l, v], i) => <div key={l}><dt>{l}</dt><dd style={{ fontSize: 34, color: i === st.length - 1 ? 'var(--yellow)' : undefined }}>{v}</dd></div>)}</dl></section>
      <div className={side ? 'cols' : ''}>
        {second ? <div className="stack" style={{ gap: 18 }}>{main}<section className="card"><h2>{second.title}</h2>{second.note && rows.some(second.is) && <p className="muted small">{second.note(rows.filter(second.is))}</p>}{list(rows.filter(second.is), second.add ?? '', () => second.fields ?? [], second.line, second.empty)}</section></div> : main}
        {side && <section className="card">{side(rows, x)}</section>}
      </div>
    </div>
  </>;
}
export const sum = (r: Entry[], k: string) => r.reduce((s, e) => s + (e[k] ?? 0), 0);
export const Lines = ({ title, rows }: { title: string; rows: [string, string][] }) => <><h2>{title}</h2><div className="list" style={{ marginTop: 14 }}>{rows.map(([l, v]) => <div key={l} className="row between"><span>{l}</span><b>{v}</b></div>)}</div></>;
