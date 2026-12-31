import { COST, dayLabel, money, price, RESULT } from '@/lib/text';

export type ListCampaign = { key: string; name: string; running: boolean; spend: number; results: number | null; result_type: string | null;
  budget: number | null; budget_type: 'daily' | 'lifetime' | null; ends_on: string | null };

/** الحملات زي ما هي في الشيت: الشغال ظاهر، واللي وقف مقفول تحته */
export function CampaignList({ rows }: { rows: ListCampaign[] }) {
  const on = rows.filter((c) => c.running), off = rows.filter((c) => !c.running);
  const list = (rs: ListCampaign[]) => <div className="list">{rs.map((c) => <div key={c.key} className="stack-s">
    <div className="row between"><b style={{ overflowWrap: 'anywhere' }}>{c.name}</b><b style={{ whiteSpace: 'nowrap' }}>{money(c.spend)} ج</b></div>
    <p className="small muted">{[c.results != null && `${money(c.results)} ${RESULT[c.result_type ?? 'other'] ?? RESULT.other}`, c.results != null && c.results > 0 && `${COST[c.result_type ?? 'other'] ?? COST.other} ${price(c.spend / c.results)} ج`, c.budget != null && `ميزانية ${money(c.budget)} ج${c.budget_type === 'daily' ? ' في اليوم' : ''}`, c.running && c.ends_on && `هتنتهي ${dayLabel(c.ends_on)}`].filter(Boolean).join(' · ')}</p></div>)}</div>;
  return <>{on.length > 0 && list(on)}{off.length > 0 && <details><summary>اللي وقف ({off.length})</summary>{list(off)}</details>}</>;
}
