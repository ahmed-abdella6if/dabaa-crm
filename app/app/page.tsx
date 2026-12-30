import Link from 'next/link';
import { Plus, Search } from 'lucide-react';
import { AdCard } from '@/components/ad';
import { Empty, Period, readMonth, type SP } from '@/components/bits';
import { NotesInbox } from '@/components/notes';
import { DayChart } from '@/components/chart';
import { requireMember } from '@/lib/auth';
import { admins, byAccount, counts, daily, listAds, pendingNotes, summary } from '@/lib/data';
import { asMember } from '@/lib/db';
import { cairoToday, money } from '@/lib/text';

export default async function Page({ searchParams }: { searchParams: SP }) {
  const me = await requireMember(), admin = me.role === 'admin', sp = await searchParams;
  const search = typeof sp.q === 'string' ? sp.q.trim().slice(0, 100) : '';
  const tab = search ? 'search' : ['today', 'active', 'waiting', 'all'].includes(String(sp.tab)) ? String(sp.tab) : admin ? 'dash' : 'active';
  const month = readMonth(sp.m), today = cairoToday();
  const d = await asMember(me.id, async (q) => ({
    c: await counts(q), admins: await admins(q),
    ads: tab === 'dash' ? [] : await listAds(q, tab === 'search' ? { search } : tab === 'today' ? { day: today } : tab === 'all' ? { month } : { status: tab }),
    dash: tab === 'dash' ? { s: await summary(q, month), acc: await byAccount(q, month), days: month ? await daily(q, month) : [], notes: await pendingNotes(q) } : null,
  }));
  const tabs = [...(admin ? [['dash', 'الداش بورد']] : []), ['active', `نشط (${d.c.active})`], ['waiting', `منتظر السحب (${d.c.waiting})`], ['today', `اليوم (${d.c.today})`], ['all', 'كل الإعلانات']];
  return <>
    <div className="top"><h1>{admin ? 'الأساسي' : `شغل ${me.name}`}</h1>
      <div className="row grow" style={{ maxWidth: 520 }}><form className="row grow" action="/app" role="search" style={{ position: 'relative' }}>
        <Search size={18} style={{ position: 'absolute', insetInlineStart: 13 }} aria-hidden /><input className="input" style={{ paddingInlineStart: 40 }} name="q" defaultValue={search} placeholder="اسم أو رقم تفعيلة" aria-label="دوّر على إعلان" /></form>
        <Link className="btn p hide-m" href="/app/new"><Plus size={20} />ضيف إعلان</Link></div></div>
    <div className="stack">
      <div className="tabs">{tabs.map(([k, t]) => <Link key={k} href={k === (admin ? 'dash' : 'active') ? '/app' : `/app?tab=${k}`} aria-current={tab === k ? 'page' : undefined}>{t}</Link>)}</div>
      {(tab === 'all') && <Period base="/app" month={month} />}
      {d.dash ? <Dash {...d.dash} c={d.c} month={month} /> : <>
        {search && <p className="muted">نتايج &quot;{search}&quot;: {d.ads.length}</p>}
        {d.ads.length ? <div className="ads">{d.ads.map((a) => <AdCard key={a.id} ad={a} me={{ id: me.id, admin, all: admin || me.sees_all }} admins={d.admins} />)}</div>
          : <Empty>{search ? 'مفيش إعلان بالاسم أو الرقم ده.' : tab === 'waiting' ? 'مفيش إعلانات مستنية اسكرين السحب.' : tab === 'today' ? 'مفيش إعلانات اتسجلت النهارده.' : 'مفيش إعلانات هنا لسه.'}</Empty>}
      </>}
    </div>
  </>;
}

function Dash({ s, acc, days, c, month, notes }: { notes: Awaited<ReturnType<typeof pendingNotes>>; s: Awaited<ReturnType<typeof summary>>; acc: Awaited<ReturnType<typeof byAccount>>; days: Awaited<ReturnType<typeof daily>>; c: Awaited<ReturnType<typeof counts>>; month: string | null }) {
  const top = Math.max(1, ...acc.map((a) => a.transferred)), people = s.new_count + s.old_count;
  const len = month ? new Date(Date.UTC(+month.slice(0, 4), +month.slice(5, 7), 0)).getUTCDate() : 0;
  return <>
    <Period base="/app" month={month} />
    <section className="hero">
      <div><p className="lab">صافي المكسب بعد المصاريف</p><p className="big">{money(s.clear)}</p><p className="lab">مكسب النهارده {money(c.today_profit)} من {c.today_company} إعلان</p></div>
      <dl className="tiles">
        <div><dt>العملاء حولوا</dt><dd>{money(s.transferred)}</dd></div><div><dt>الصافي</dt><dd>{money(s.net)}</dd></div><div><dt>صرف زيادة</dt><dd>{money(s.over)}</dd></div>
        <div><dt>مكسب الإعلانات</dt><dd>{money(s.profit)}</dd></div><div><dt>الالتزامات وإعلاناتنا</dt><dd>{money(-(s.obligations + s.ours))}</dd></div><div><dt>الباقي بعد التحويش</dt><dd>{money(s.left)}</dd></div>
      </dl>
    </section>
    <div className="todo">
      <Link href="/app/spend" className={c.to_close ? 'hot' : ''}><b>{c.to_close}</b><span>صرفوا الصافي ولازم يتقفلوا</span></Link>
      <Link href="/app/spend" className={c.unpaid ? 'hot' : ''}><b>{c.unpaid}</b><span>شغالين والعميل محولش</span></Link>
      <Link href="/app?tab=waiting"><b>{c.waiting}</b><span>خلصوا ومستنيين اسكرين السحب</span></Link>
    </div>
    <NotesInbox notes={notes} />
    <div className="cols">
      <section className="card">{month ? <><h2>مكسب كل يوم</h2>{days.length ? <DayChart data={days} days={len} /> : <Empty>مفيش إعلانات في الشهر ده.</Empty>}</> : <><h2>من الأول</h2><p className="muted">{s.count} إعلان، حولوا {money(s.transferred)}، ومكسبهم {money(s.profit)}.</p></>}</section>
      <div className="stack" style={{ gap: 18 }}>
        <section className="card stack"><h2 style={{ margin: 0 }}>العملاء · {s.count} إعلان</h2>
          {people > 0 && <div className="split" aria-hidden>{s.new_count > 0 && <i style={{ flex: s.new_count, background: 'var(--orange)' }} />}{s.old_count > 0 && <i style={{ flex: s.old_count, background: 'var(--brown-6)' }} />}</div>}
          <div className="list">{([['عميل جديد', 'var(--orange)', s.new_count, s.new_transferred, s.new_profit], ['عميل قديم', 'var(--brown-6)', s.old_count, s.old_transferred, s.old_profit]] as const).map(([t, col, n, tr, p]) =>
            <div key={t} className="row between"><span className="row"><i className="dot" style={{ background: col }} /><b>{n}</b> {t}</span><span className="small muted">حولوا <b style={{ color: 'var(--ink)' }}>{money(tr)}</b> · مكسب <b style={{ color: 'var(--ink)' }}>{money(p)}</b></span></div>)}</div></section>
        <section className="card"><h2>الحسابات الإعلانية</h2>{acc.length ? <div className="list">{acc.map((a) => <div key={a.name} className="stack-s"><div className="row between"><bdi className="b">{a.name}</bdi><b>{money(a.transferred)}</b></div>
          <div className="bar"><i style={{ width: `${(a.transferred / top) * 100}%` }} /></div><div className="row between small muted"><span>{a.count} إعلان، مكسب {money(a.profit)}</span>{a.over > 0 && <span className="bad">صرف زيادة {money(a.over)}</span>}</div></div>)}</div> : <p className="muted">لسه مفيش.</p>}</section>
      </div>
    </div>
  </>;
}
