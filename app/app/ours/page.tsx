import type { SP } from '@/components/bits';
import { EntryPage, Lines, sum } from '@/components/entry-page';
import { summary } from '@/lib/data';
import { money } from '@/lib/text';
export default function Page({ searchParams }: { searchParams: SP }) {
  return <EntryPage kind="ours" path="/app/ours" title="إعلاناتنا" note="إعلانات الشركة لنفسها" add="ضيف إعلان لينا" empty="لسه مفيش إعلانات للشركة." sp={searchParams} extra={summary}
    fields={(e) => [{ name: 'name', label: 'اسم الإعلان', required: true }, { name: 'amount', label: 'صرف كام', money: true, required: true, lock: e?.linked, hint: e?.linked ? 'بيتحدث من الشيت لوحده' : undefined }]}
    stats={(r, x) => [['صرفنا كام', money(sum(r, 'amount'))], ['عملاء جداد', String(x.new_count)], ['العميل الجديد وقف بـ', x.new_count ? money(sum(r, 'amount') / x.new_count) : '—']]}
    line={(e) => <b>{money(e.amount)}</b>}
    side={(r, x) => <Lines title="رجعت بإيه" rows={[['عملاء جداد حولوا', money(x.new_transferred)], ['مكسبنا منهم', money(x.new_profit)], ['بعد صرف إعلاناتنا', money(x.new_profit - sum(r, 'amount'))]]} />} />;
}
