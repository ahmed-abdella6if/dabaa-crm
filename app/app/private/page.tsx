import Link from 'next/link';
import type { SP } from '@/components/bits';
import { CampaignList } from '@/components/campaign-list';
import { EntryPage, sum } from '@/components/entry-page';
import { View } from '@/components/shots';
import { LinkSelect } from '@/components/spend';
import { ClearPrivate, PrivateUpload } from '@/components/private-sheet';
import { requireAdmin } from '@/lib/auth';
import { adOptions, type Entry, privateLeft } from '@/lib/data';
import type { Q } from '@/lib/db';
import { type PrivateCampaign, privateCampaigns } from '@/lib/private-sheet';
import { money, timeLabel } from '@/lib/text';

const Sheet = ({ rows }: { rows: PrivateCampaign[] }) => <div className="stack"><h2>شيت البرايفت</h2><PrivateUpload />
    {rows.length ? <><div className="row between"><span>صرفوا كلهم</span><b>{money(rows.reduce((s, c) => s + c.spend, 0))} ج</b></div>
      <CampaignList rows={rows} />
      <p className="small muted">آخر تحديث {timeLabel(rows.reduce((m, c) => (c.updated_at > m ? c.updated_at : m), ''))}</p><ClearPrivate /></>
      : <p className="muted small">ارفع شيت حسابك الخاص من Ads Manager، وهتشوف هنا كل حملة صرفت كام وجابت إيه.</p>}</div>;

export default async function Page({ searchParams }: { searchParams: SP }) {
  const me = await requireAdmin(), net = me.private_kind === 'net';
  const shot = (e: Entry) => e.shot && <div style={{ width: 52 }}><View id={e.shot} label="" /></div>;
  const base = { kind: 'private' as const, path: '/app/private', title: `${me.name} برايفت`, note: 'محدش بيشوف الصفحة دي غيرك، ومش داخلة في حسابات الشركة.', sp: searchParams, empty: 'لسه مفيش شغل برايفت في المدة دي.', shot: 'اسكرين التحويل',
    extra: async (q: Q, month: string | null) => ({ month, sheet: await privateCampaigns(q), left: await privateLeft(q), ads: await adOptions(q), c: await q<{ id: string; name: string; spend: number }>(`select id, name, spend::float8 as spend from app.campaigns where link='private' and running order by spend desc`) }),
    side: (_: Entry[], x: { ads: { id: string; label: string }[]; c: { id: string; name: string; spend: number }[]; sheet: PrivateCampaign[] }) => <div className="stack"><Sheet rows={x.sheet} /><h2>حملاتي على حسابات الشركة</h2>{x.c.length ? x.c.map((c) => <div key={c.id} className="stack-s"><p className="row between"><span className="small">{c.name}</span><b>{money(c.spend)}</b></p><LinkSelect id={c.id} name={c.name} ads={x.ads} value="private" /></div>)
      : <p className="muted small">الحملة اللي تعلّم عليها برايفت في نتائج الصرف بتظهر هنا، وبتختفي من عند شريكك.</p>}</div> };
  const tag = (e: Entry) => e.ad_id && <Link className="pill" href={`/app/ads/${e.ad_id}`}>{e.number != null && <>تفعيلة {e.number} · </>}{e.by}</Link>;
  const moved = (e: Entry) => e.net == null;
  return net
    ? <EntryPage {...base} add="ضيف إعلان" fields={() => [{ name: 'name', label: 'اسم الإعلان', required: true }, { name: 'net', label: 'الصافي', money: true, required: true }, { name: 'ends_on', label: 'تاريخ الانتهاء', date: true, hint: 'مش لازم.' }]}
        second={{ main: 'الإعلانات', title: 'التحويلات', add: 'ضيف تحويل', empty: 'لسه مفيش تحويلات في المدة دي.', is: moved, line: (e) => <>{shot(e)}<b>{money(e.transferred)}</b></>,
          fields: [{ name: 'transferred', label: 'حوّلت كام', money: true, required: true }, { name: 'name', label: 'حوّلت لمين', hint: 'مش لازم.' }] }}
        stats={(r, x) => [['عدد الإعلانات', String(r.filter((e) => !moved(e)).length)], ['توتال الصافي', money(sum(r, 'net'))], ['توتال التحويل', money(sum(r, 'transferred'))],
          // الباقي رصيد، فبيتحسب من الأول حتى لو التحويل جه في شهر تاني
          [x.month ? 'الباقي من كل الشهور' : 'الباقي', money(x.left)]]} line={(e) => <>{shot(e)}{tag(e)}<b>{money(e.net)}</b></>} />
    : <EntryPage {...base} add="ضيف عميل" fields={() => [{ name: 'name', label: 'العميل', required: true }, { name: 'transferred', label: 'حول كام', money: true }, { name: 'spent', label: 'إعلانه صرف كام', money: true }]}
        // إعلاناته اللي الموظفين سجلوها بالصافي بس: لوحدها، لأن مفيش محول يتحسب في الباقي
        second={{ main: 'العملاء', title: 'إعلانات سجلها الموظفين', empty: 'لسه مفيش إعلانات في المدة دي.', is: (e) => !!e.auto,
          note: (r) => `الصافي ${money(sum(r, 'net'))}، صرفوا ${money(sum(r, 'spend'))}. مش محسوبين في الأرقام اللي فوق.`,
          line: (e) => <>{shot(e)}{tag(e)}<div className="small muted" style={{ textAlign: 'end' }}>صرف {money(e.spend)}<br /><b style={{ color: 'var(--ink)' }}>الصافي {money(e.net)}</b></div></> }}
        stats={(r) => [['العملاء حولوا', money(sum(r, 'transferred'))], ['الإعلانات صرفت', money(sum(r, 'spent'))], ['الباقي', money(sum(r, 'transferred') - sum(r, 'spent'))]]}
        line={(e) => <>{shot(e)}<div className="small muted" style={{ textAlign: 'end' }}>حول {money(e.transferred)} · صرف {money(e.spent)}<br /><b style={{ color: 'var(--ink)' }}>الباقي {money((e.transferred ?? 0) - (e.spent ?? 0))}</b></div></>} />;
}
