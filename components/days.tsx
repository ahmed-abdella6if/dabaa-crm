import Link from 'next/link';
import type { Day, DayAd } from '@/lib/data';
import { cairoToday, dayLabel, money, weekday } from '@/lib/text';

const count = (n: number) => (n === 0 ? 'مفيش إعلانات' : n === 1 ? 'إعلان واحد' : n === 2 ? 'إعلانين' : `${n} ${n <= 10 ? 'إعلانات' : 'إعلان'}`);
/** المكسب يوم بيوم، وكل يوم بيفتح على إعلاناته ومصاريفه */
export function Days({ days, ads, month }: { days: Day[]; ads: DayAd[]; month: string }) {
  const today = cairoToday();
  return <div className="list days">{[...days].reverse().map((d) => {
    const date = `${month}-${String(d.day).padStart(2, '0')}`, mine = ads.filter((a) => a.date === date);
    return <details key={d.day} open={date === today}>
      <summary><span className="grow"><b>{date === today ? 'النهارده' : `${weekday(date)} ${dayLabel(date)}`}</b><span className="small muted">{count(d.count)}{d.costs > 0 && ` · مصاريف ${money(d.costs)}`}</span></span>
        <b className={`sum ${d.clear < 0 ? 'bad' : 'good'}`}>{money(d.clear)}</b></summary>
      <div className="stack-s in">
        {mine.map((a) => <Link key={a.id} href={`/app/ads/${a.id}`} className="row between"><span className="grow"><b>{a.name}</b><span className="small muted">تفعيلة {a.number} · {a.by}<br />{a.transferred == null ? 'العميل محولش' : `حوّل ${money(a.transferred)}، الصافي ${money(a.net)}`}{a.over > 0 && `، صرف زيادة ${money(a.over)}`}</span></span>
          <b className={(a.profit ?? 0) < 0 ? 'bad' : ''}>{money(a.profit)}</b></Link>)}
        {d.costs > 0 && <><div className="row between"><span>مكسب الإعلانات</span><b>{money(d.profit)}</b></div>
          {d.obligations > 0 && <div className="row between"><span>الالتزامات</span><b className="bad">{money(-d.obligations)}</b></div>}
          {d.ours > 0 && <div className="row between"><span>إعلاناتنا</span><b className="bad">{money(-d.ours)}</b></div>}</>}
      </div></details>;
  })}</div>;
}
