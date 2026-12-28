'use client';
import { useState } from 'react';
import { money } from '@/lib/text';

type D = { day: number; count: number; transferred: number; profit: number };
const nice = (v: number) => { const p = 10 ** Math.floor(Math.log10(v)); return [1, 2, 2.5, 5, 10].map((k) => k * p).find((x) => x >= v)!; };

export function DayChart({ data, days }: { data: D[]; days: number }) {
  const [at, set] = useState<number | null>(null);
  const max = Math.max(...data.map((d) => d.profit), 0), min = Math.min(...data.map((d) => d.profit), 0);
  const step = nice(Math.max(max, -min, 10) / 2), top = Math.max(1, Math.ceil(max / step)) * step, low = Math.floor(min / step) * step;
  const y = (v: number) => ((v - low) / (top - low)) * 100;
  const ticks: number[] = []; for (let t = low; t <= top + 1; t += step) ticks.push(t);
  const by = new Map(data.map((d) => [d.day, d]));
  const all = Array.from({ length: days }, (_, i) => i + 1);
  const cur = at ? by.get(at) : undefined;
  return (
    <div style={{ paddingTop: 34 }}>
      <div className="chart" onMouseLeave={() => set(null)}>
        {ticks.map((t) => <div key={t} className="g" style={{ bottom: `${y(t)}%`, borderColor: t === 0 ? '#B79F8A' : undefined }}><span>{money(t)}</span></div>)}
        <div className="bars">{all.map((n) => {
          const d = by.get(n);
          return <button key={n} type="button" className="c" onMouseEnter={() => set(n)} onFocus={() => set(n)} onBlur={() => set(null)} onClick={() => set(n)}
            tabIndex={d ? 0 : -1} aria-label={d ? `يوم ${n}: مكسب ${money(d.profit)}، ${d.count} إعلان` : `يوم ${n}: مفيش`}>
            {d && d.profit !== 0 && <i className={d.profit < 0 ? 'neg' : ''} style={d.profit > 0 ? { bottom: `${y(0)}%`, height: `${y(d.profit) - y(0)}%` } : { bottom: `${y(d.profit)}%`, height: `${y(0) - y(d.profit)}%` }} />}
          </button>;
        })}</div>
        {at && <div className="tip" style={{ right: `clamp(0%, ${((at - 0.5) / days) * 100}%, 100%)`, transform: `translateX(${((at - 0.5) / days) * 100}%)` }}>
          <b>يوم {at}</b>{cur ? <> · مكسب {money(cur.profit)}<br />{cur.count} إعلان، حولوا {money(cur.transferred)}</> : ' · مفيش إعلانات'}</div>}
      </div>
      <div className="axis" aria-hidden>{all.map((n) => <span key={n} className={n === 1 || n % 5 === 0 ? 'k' : ''}>{n === 1 || n % 5 === 0 || days < 12 ? n : ''}</span>)}</div>
      <details><summary>الأرقام في جدول</summary><table className="num"><thead><tr><th>اليوم</th><th>إعلانات</th><th>حولوا</th><th>المكسب</th></tr></thead>
        <tbody>{data.map((d) => <tr key={d.day}><td>{d.day}</td><td>{d.count}</td><td>{money(d.transferred)}</td><td>{money(d.profit)}</td></tr>)}</tbody></table></details>
    </div>
  );
}
