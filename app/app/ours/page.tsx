import type { SP } from '@/components/bits';
import { CampaignList } from '@/components/campaign-list';
import { EntryPage, Lines, sum } from '@/components/entry-page';
import { OursAccountForm, OursUpload } from '@/components/ours-sheet';
import { summary } from '@/lib/data';
import type { Q } from '@/lib/db';
import { type OursAccount, oursAccounts, type OursCampaign, oursCampaigns } from '@/lib/ours';
import { money, timeLabel } from '@/lib/text';

function Sheet({ acc, rows }: { acc: OursAccount[]; rows: OursCampaign[] }) {
  const old = rows.reduce((s, c) => s + c.old_spend, 0), last = acc.reduce((m, a) => (a.at && a.at > m ? a.at : m), '');
  return <div className="stack"><h2>شيت إعلاناتنا</h2>
    {acc.length ? <><OursUpload accounts={acc} /><details><summary>ضيف حساب تاني</summary><OursAccountForm /></details></>
      : <><p className="muted small">ضيف الحساب الإعلاني بتاع إعلانات الشركة، وبعدها ارفع الشيت بتاعه من هنا.</p><OursAccountForm /></>}
    {rows.length > 0 && <><div className="row between"><span>صرفوا من الأول</span><b style={{ whiteSpace: 'nowrap' }}>{money(rows.reduce((s, c) => s + c.spend, 0))} ج</b></div>
      {old > 0 && <p className="muted small">منهم {money(old)} ج قبل أول شيت، ودول مش مخصومين من المكسب.</p>}
      <CampaignList rows={rows} /></>}
    {last && <p className="muted small">آخر تحديث {timeLabel(last)}</p>}</div>;
}

export default function Page({ searchParams }: { searchParams: SP }) {
  return <EntryPage kind="ours" path="/app/ours" title="إعلاناتنا" note="إعلانات الشركة لنفسها" add="ضيف إعلان لينا" empty="لسه مفيش صرف على إعلانات الشركة في المدة دي." sp={searchParams}
    extra={async (q: Q, month: string | null) => ({ ...(await summary(q, month)), acc: await oursAccounts(q), camps: await oursCampaigns(q) })}
    fields={(e) => [{ name: 'name', label: 'اسم الإعلان', required: true }, { name: 'amount', label: 'صرف كام', money: true, required: true, lock: e?.linked, hint: e?.linked ? 'بيتحدث من الشيت لوحده' : undefined }]}
    stats={(r, x) => [['صرفنا كام', money(sum(r, 'amount'))], ['عملاء جداد', String(x.new_count)], ['العميل الجديد وقف بـ', x.new_count ? money(sum(r, 'amount') / x.new_count) : '—']]}
    line={(e) => <>{e.auto && <span className="pill">من الشيت</span>}<b>{money(e.amount)}</b></>}
    side={(r, x) => <div className="stack"><Sheet acc={x.acc} rows={x.camps} /><div><Lines title="رجعت بإيه" rows={[['عملاء جداد حولوا', money(x.new_transferred)], ['مكسبنا منهم', money(x.new_profit)], ['بعد صرف إعلاناتنا', money(x.new_profit - sum(r, 'amount'))]]} /></div></div>} />;
}
