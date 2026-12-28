import Link from 'next/link';
import { Empty } from '@/components/bits';
import { Plus } from 'lucide-react';
import { CampaignPhone, LinkSelect, SheetUpload } from '@/components/spend';
import { requireAdmin, run } from '@/lib/auth';
import { adOptions, spendBoard, type SpendAd } from '@/lib/data';
import { badPhoneIn, cairoToday, dayLabel, money, timeLabel } from '@/lib/text';

function Group({ title, hint, list, red }: { title: string; hint: string; list: SpendAd[]; red?: boolean }) {
  if (!list.length) return null;
  return <section className="card"><h2 style={{ margin: 0 }}>{title} <span className="muted">{list.length}</span></h2><p className="muted small" style={{ marginBottom: 14 }}>{hint}</p>
    <div className="list">{list.map((a) => <Link key={a.id} href={`/app/ads/${a.id}`} className="stack-s" style={{ display: 'grid' }}>
      <div className="row between"><b>{a.name}</b><span className="num small"><b>{money(a.spend ?? 0)}</b> من {money(a.net)}</span></div>
      <div className={`bar ${red ? 'red' : ''}`}><i style={{ width: `${Math.min(100, ((a.spend ?? 0) / a.net) * 100)}%` }} /></div>
      <div className="row between small muted"><bdi>{a.account} · {a.number}</bdi><span className={red || a.unpaid ? 'bad b' : 'b'}>{[a.spend != null && a.spend > a.net ? `زيادة ${money(a.spend - a.net)}` : a.spend != null ? `فاضل ${money(a.net - a.spend)}` : '',
        a.hours_left != null && a.hours_left < 12 ? (a.hours_left < 1.5 ? 'يخلص خلال ساعة تقريبًا' : a.hours_left < 2.5 ? 'يخلص بعد ساعتين تقريبًا' : `يخلص بعد ${Math.round(a.hours_left)} ساعات تقريبًا`) : '', a.unpaid ? 'محولش' : ''].filter(Boolean).join(' · ')}</span></div></Link>)}</div></section>;
}
export default async function Page() {
  await requireAdmin();
  const { b, ads } = await run(async (q) => ({ b: await spendBoard(q), ads: await adOptions(q) }));
  const calm = !b.close.length && !b.near.length && !b.unpaid.length && !b.loose.length, today = cairoToday();
  return <>
    <div className="top"><h1>نتائج الصرف</h1></div>
    <div className="cols">
      <div className="stack" style={{ gap: 18 }}>
        <section className="hero" style={{ gridTemplateColumns: 'minmax(0,1fr)' }}><dl className="tiles"><div><dt>محتاجين يتقفلوا دلوقتي</dt><dd style={{ color: 'var(--yellow)', fontSize: 34 }}>{b.close.length}</dd></div>
          <div><dt>صرف زيادة عن الصافي</dt><dd style={{ fontSize: 34 }}>{money(b.over)}</dd></div><div><dt>اتصرف من آخر تحديث</dt><dd style={{ fontSize: 34 }}>{money(b.since)}</dd></div></dl></section>
        <Group red title="اقفلهم دلوقتي" hint="صرفوا الصافي كله أو أكتر، ولسه شغالين. اقفلهم من Ads Manager." list={b.close} />
        <Group title="قربوا يخلصوا" hint="هيخلصوا قبل التحديث الجاي، أو صرفوا 90% من الصافي." list={b.near} />
        <Group red title="شغالين والعميل محولش" hint="الصرف ده طالع من جيب الشركة." list={b.unpaid} />
        {b.loose.length > 0 && <section className="card"><h2 style={{ margin: 0 }}>حملات مش متسجلة <span className="muted">{b.loose.length}</span></h2><p className="muted small" style={{ marginBottom: 14 }}>شغالة على الحسابات ومش مربوطة بإعلان. العميل بيتابعها من رقمه لو مكتوب في اسمها. سجّلها عشان تتحسب في المكسب.</p>
          <div className="list">{b.loose.map((c) => <div key={c.id} className="stack-s"><div className="row between"><b style={{ overflowWrap: 'anywhere' }}>{c.name}</b><b>{money(c.spend)}</b></div><bdi className="small muted">{c.account}</bdi><CampaignPhone id={c.id} name={c.name} phone={c.phone} fixed={c.fixed} bad={badPhoneIn(c.name)} />
            <div className="row wrap"><Link className="btn d s" href={`/app/new?c=${c.id}`}><Plus size={18} />سجّل الإعلان ده</Link><div className="grow" style={{ minWidth: 170 }}><LinkSelect id={c.id} name={c.name} ads={ads} /></div></div></div>)}</div></section>}
        {calm && <div className="card"><Empty>كله تمام. مفيش حاجة محتاجة تتقفل دلوقتي.</Empty></div>}
      </div>
      <div className="stack" style={{ gap: 18 }}>
        <section className="card stack">{b.uploads.length ? <SheetUpload accounts={b.uploads} /> : <p>ضيف حساب إعلاني الأول من <Link className="b" href="/app/team">صفحة الفريق</Link>.</p>}
          <details><summary>أطلّع الشيت إزاي؟</summary><ol style={{ margin: 0, paddingInlineStart: 20 }}><li>افتح Ads Manager من كمبيوتر، تبويب Campaigns.</li><li>اكتب رقم العميل في اسم كل حملة.</li><li>خلي المدة Maximum.</li><li>اعمل Export بصيغة ‎.csv أو ‎.xlsx.</li><li>اديه لكلود، أو ارفعه هنا.</li></ol></details></section>
        <section className="card"><h2>آخر تحديث</h2><div className="list">{b.uploads.map((u) => <div key={u.id} className="stack-s"><bdi className="b">{u.name}</bdi>
          {u.at ? <span className="small muted">{timeLabel(u.at)}{u.source === 'claude' ? ' · عن طريق كلود' : ''}</span> : <span className="small muted">لسه متحدثش</span>}
          {u.data_until && u.data_until < today && <span className="pill waiting" style={{ justifySelf: 'start' }}>الأرقام لحد يوم {dayLabel(u.data_until)}</span>}</div>)}</div></section>
      </div>
    </div>
  </>;
}
