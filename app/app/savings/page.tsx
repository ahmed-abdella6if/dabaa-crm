import type { SP } from '@/components/bits';
import { EntryPage, Lines, sum } from '@/components/entry-page';
import { admins, summary } from '@/lib/data';
import { asMember } from '@/lib/db';
import { requireAdmin } from '@/lib/auth';
import { money } from '@/lib/text';
export default async function Page({ searchParams }: { searchParams: SP }) {
  const me = await requireAdmin(), names = (await asMember(me.id, admins)).map((a) => a.name);
  return <EntryPage kind="savings" path="/app/savings" title="تحويش" add="ضيف تحويش" empty="لسه محدش حوش في المدة دي." sp={searchParams} extra={summary}
    fields={() => [{ name: 'name', label: 'مين حوش', required: true, suggest: names }, { name: 'amount', label: 'حوش كام', money: true, required: true }]}
    stats={(r, x) => [['صافي المكسب', money(x.clear)], ['توتال التحويش', money(sum(r, 'amount'))], ['الباقي', money(x.left)]]}
    line={(e) => <b>{money(e.amount)}</b>}
    side={(r) => <Lines title="كل واحد حوش كام" rows={[...new Set(r.map((e) => e.name))].map((n) => [n, money(sum(r.filter((e) => e.name === n), 'amount'))])} />} />;
}
