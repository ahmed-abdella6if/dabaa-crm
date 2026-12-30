import type { SP } from '@/components/bits';
import { EntryPage, sum } from '@/components/entry-page';
import { View } from '@/components/shots';
import { LinkSelect } from '@/components/spend';
import { ClearPrivate, PrivateUpload } from '@/components/private-sheet';
import { requireAdmin } from '@/lib/auth';
import { adOptions, type Entry } from '@/lib/data';
import type { Q } from '@/lib/db';
import { type PrivateCampaign, privateCampaigns } from '@/lib/private-sheet';
import { dayLabel, money, RESULT, timeLabel } from '@/lib/text';

const Sheet = ({ rows }: { rows: PrivateCampaign[] }) => {
  const on = rows.filter((c) => c.running), off = rows.filter((c) => !c.running);
  const list = (rs: PrivateCampaign[]) => <div className="list">{rs.map((c) => <div key={c.key} className="stack-s">
    <div className="row between"><b style={{ overflowWrap: 'anywhere' }}>{c.name}</b><b style={{ whiteSpace: 'nowrap' }}>{money(c.spend)} ج</b></div>
    <p className="small muted">{[c.results != null && `${money(c.results)} ${RESULT[c.result_type ?? 'other'] ?? RESULT.other}`, c.budget != null && `ميزانية ${money(c.budget)} ج${c.budget_type === 'daily' ? ' في اليوم' : ''}`, c.running && c.ends_on && `هتنتهي ${dayLabel(c.ends_on)}`].filter(Boolean).join(' · ')}</p></div>)}</div>;
  return <div className="stack"><h2>شيت البرايفت</h2><PrivateUpload />
    {rows.length ? <><div className="row between"><span>صرفوا كلهم</span><b>{money(rows.reduce((s, c) => s + c.spend, 0))} ج</b></div>
      {on.length > 0 && list(on)}
      {off.length > 0 && <details><summary>اللي وقف ({off.length})</summary>{list(off)}</details>}
      <p className="small muted">آخر تحديث {timeLabel(rows.reduce((m, c) => (c.updated_at > m ? c.updated_at : m), ''))}</p><ClearPrivate /></>
      : <p className="muted small">ارفع شيت حسابك الخاص من Ads Manager، وهتشوف هنا كل حملة صرفت كام وجابت إيه.</p>}</div>;
};

export default async function Page({ searchParams }: { searchParams: SP }) {
  const me = await requireAdmin(), net = me.private_kind === 'net';
  const shot = (e: Entry) => e.shot && <div style={{ width: 52 }}><View id={e.shot} label="" /></div>;
  const base = { kind: 'private' as const, path: '/app/private', title: `${me.name} برايفت`, note: 'محدش بيشوف الصفحة دي غيرك، ومش داخلة في حسابات الشركة.', sp: searchParams, empty: 'لسه مفيش شغل برايفت في المدة دي.', shot: 'اسكرين التحويل',
    extra: async (q: Q, month: string | null) => ({ month, sheet: await privateCampaigns(q), left: (await q<{ v: number }>('select (coalesce(sum(net),0) - coalesce(sum(transferred),0))::float8 as v from app.private_entries'))[0].v, ads: await adOptions(q), c: await q<{ id: string; name: string; spend: number }>(`select id, name, spend::float8 as spend from app.campaigns where link='private' and running order by spend desc`) }),
    side: (_: Entry[], x: { ads: { id: string; label: string }[]; c: { id: string; name: string; spend: number }[]; sheet: PrivateCampaign[] }) => <div className="stack"><Sheet rows={x.sheet} /><h2>حملاتي على حسابات الشركة</h2>{x.c.length ? x.c.map((c) => <div key={c.id} className="stack-s"><p className="row between"><span className="small">{c.name}</span><b>{money(c.spend)}</b></p><LinkSelect id={c.id} name={c.name} ads={x.ads} value="private" /></div>)
      : <p className="muted small">الحملة اللي تعلّم عليها برايفت في نتائج الصرف بتظهر هنا، وبتختفي من عند شريكك.</p>}</div> };
  const moved = (e: Entry) => e.net == null;
  return net
    ? <EntryPage {...base} add="ضيف إعلان" fields={() => [{ name: 'name', label: 'اسم الإعلان', required: true }, { name: 'net', label: 'الصافي', money: true, required: true }]}
        second={{ title: 'التحويلات', add: 'ضيف تحويل', empty: 'لسه مفيش تحويلات في المدة دي.', is: moved, line: (e) => <>{shot(e)}<b>{money(e.transferred)}</b></>,
          fields: [{ name: 'transferred', label: 'حوّلت كام', money: true, required: true }, { name: 'name', label: 'حوّلت لمين', hint: 'مش لازم.' }] }}
        stats={(r, x) => [['عدد الإعلانات', String(r.filter((e) => !moved(e)).length)], ['توتال الصافي', money(sum(r, 'net'))], ['توتال التحويل', money(sum(r, 'transferred'))],
          // الباقي رصيد، فبيتحسب من الأول حتى لو التحويل جه في شهر تاني
          [x.month ? 'الباقي من كل الشهور' : 'الباقي', money(x.left)]]} line={(e) => <>{shot(e)}<b>{money(e.net)}</b></>} />
    : <EntryPage {...base} add="ضيف عميل" fields={() => [{ name: 'name', label: 'العميل', required: true }, { name: 'transferred', label: 'حول كام', money: true }, { name: 'spent', label: 'إعلانه صرف كام', money: true }]}
        stats={(r) => [['العملاء حولوا', money(sum(r, 'transferred'))], ['الإعلانات صرفت', money(sum(r, 'spent'))], ['الباقي', money(sum(r, 'transferred') - sum(r, 'spent'))]]}
        line={(e) => <>{shot(e)}<div className="small muted" style={{ textAlign: 'end' }}>حول {money(e.transferred)} · صرف {money(e.spent)}<br /><b style={{ color: 'var(--ink)' }}>الباقي {money((e.transferred ?? 0) - (e.spent ?? 0))}</b></div></>} />;
}
