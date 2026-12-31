import { LogOut, Search } from 'lucide-react';
import { logout } from '@/app/actions';
import { PostLink } from '@/components/ad';
import { Empty, type SP } from '@/components/bits';
import { Side } from '@/components/nav';
import { Results } from '@/components/results';
import { requireViewer } from '@/lib/auth';
import { type WatchAd, watchAds } from '@/lib/data';
import { asMember } from '@/lib/db';
import { dayLabel, days, money, normalizePhone, timeLabel } from '@/lib/text';

export const dynamic = 'force-dynamic';

export default async function Page({ searchParams }: { searchParams: SP }) {
  const me = await requireViewer(), q = (await searchParams).q, search = typeof q === 'string' ? q.trim().slice(0, 100) : '';
  const all = await asMember(me.id, watchAds), find = search.toLowerCase(), phone = normalizePhone(search);
  const ads = !search ? all : all.filter((a) => a.name.toLowerCase().includes(find) || String(a.number) === find.replace(/^#/, '') || a.phone?.includes(phone ?? find));
  return <div className="shell"><Side role="viewer" name={me.name} />
    <div><header className="mobile-top"><img className="w" src="/wordmark.png" alt="Aldab3 Marketing Agency" /><img className="m" src="/mascot.png" alt="" /></header>
      <main className="main">
        <div className="top"><h1>الإعلانات الشغالة ({all.length})</h1>
          <form className="row grow" action="/watch" role="search" style={{ position: 'relative', flexBasis: 260, maxWidth: 420 }}>
            <Search size={18} style={{ position: 'absolute', insetInlineStart: 13 }} aria-hidden /><input className="input" style={{ paddingInlineStart: 40 }} name="q" defaultValue={search} placeholder="اسم أو رقم تفعيلة أو تليفون" aria-label="دوّر على إعلان" /></form></div>
        <div className="stack">
          {search && <p className="muted">نتايج &quot;{search}&quot;: {ads.length}</p>}
          {ads.length ? <div className="ads">{ads.map((a) => <Card key={a.id} a={a} />)}</div> : <Empty>{search ? 'مفيش إعلان شغال بالاسم أو الرقم ده.' : 'مفيش إعلانات شغالة دلوقتي.'}</Empty>}
          <form action={logout} className="row between only-m"><span className="muted">{me.name}</span><button className="btn s"><LogOut size={18} />خروج</button></form>
        </div>
      </main></div></div>;
}

function Card({ a }: { a: WatchAd }) {
  return (
    <article className="card ad">
      <div className="row wrap">{a.running ? <span className="pill active">شغال على ميتا</span> : a.running === false ? <span className="pill waiting">واقف على ميتا</span> : <span className="pill">لسه مفيش نتايج</span>}
        {a.remaining != null && a.remaining > 0 && <span className="pill">باقي {days(a.remaining)} من {a.days}</span>}</div>
      <div><h3>{a.name}</h3><p className="muted small">{a.number != null && <>تفعيلة {a.number} · </>}{a.start_date && <>{dayLabel(a.start_date)} · </>}<bdi>{a.account}</bdi></p>
        {a.phone && <p className="muted small">العميل <bdi className="ltr">{a.phone}</bdi></p>}</div>
      <dl className="figs"><div><dt>صرف</dt><dd>{money(a.spend)}</dd></div></dl>
      <Results rows={a.results} />
      {a.updated_at && <p className="muted small">آخر تحديث {timeLabel(a.updated_at)}</p>}
      {a.post_url && <div className="row"><PostLink url={a.post_url} /></div>}
    </article>
  );
}
