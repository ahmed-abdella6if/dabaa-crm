import { COST, money, price, RESULT } from '@/lib/text';

/** عدد الرسايل (أو البيع) وسعر الواحدة. cost = المصروف على النتيجة */
export function Results({ rows }: { rows: { type: string | null; results: number; cost: number | null }[] }) {
  if (!rows.length) return null;
  return <dl className="figs res">{rows.map((r) => { const k = r.type ?? 'other'; return <div key={k} className="row between">
    <div><dt>{RESULT[k] ?? RESULT.other}</dt><dd>{money(r.results)}</dd></div>
    {r.cost != null && <div><dt>{COST[k] ?? COST.other}</dt><dd>{price(r.cost)} ج</dd></div>}</div>; })}</dl>;
}
