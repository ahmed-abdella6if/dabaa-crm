import type { SP } from '@/components/bits';
import { EntryPage, Lines, sum } from '@/components/entry-page';
import { summary } from '@/lib/data';
import { money } from '@/lib/text';
const CAT: [string, string][] = [['salary', 'مرتبات'], ['rent', 'إيجار'], ['bills', 'فواتير'], ['other', 'حاجة تانية']];
export default function Page({ searchParams }: { searchParams: SP }) {
  return <EntryPage kind="obligations" path="/app/obligations" title="الالتزامات" note="المرتبات والإيجار والفواتير" add="ضيف مبلغ" empty="لسه مفيش التزامات في المدة دي." sp={searchParams} extra={summary}
    fields={() => [{ name: 'name', label: 'إيه هو', required: true }, { name: 'category', label: 'النوع', options: CAT }, { name: 'amount', label: 'المبلغ', money: true, required: true }]}
    stats={(r, x) => [['توتال الالتزامات', money(sum(r, 'amount'))], ['إعلاناتنا', money(x.ours)], ['صافي المكسب', money(x.clear)]]}
    line={(e) => <><span className="pill hide-m">{CAT.find((c) => c[0] === e.category)?.[1]}</span><b>{money(e.amount)}</b></>}
    side={(r, x) => <Lines title="الحساب" rows={[['مكسب الإعلانات', money(x.profit)], ...CAT.map(([k, t]): [string, number] => [t, sum(r.filter((e) => e.category === k), 'amount')]).filter(([, v]) => v).map(([t, v]): [string, string] => [t, money(-v)]), ['إعلاناتنا', money(-x.ours)], ['صافي المكسب', money(x.clear)]]} />} />;
}
