import { notFound } from 'next/navigation';
import { AdForm, ClientLink, DeleteAd, Figs, Finish, Links, PostLink, Shots, Status, SwapAd, Swaps } from '@/components/ad';
import { AdNotes } from '@/components/notes';
import { Results } from '@/components/results';
import { LinkSelect } from '@/components/spend';
import { requireMember, run } from '@/lib/auth';
import { accounts, adCampaigns, adOptions, listAds } from '@/lib/data';
import { cairoToday, COST, dayLabel, FOR, money, price, RESULT } from '@/lib/text';

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const me = await requireMember(), { id } = await params, admin = me.role === 'admin';
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const d = await run(async (q) => ({ ad: (await listAds(q, { id }))[0], acc: await accounts(q),
    camps: await adCampaigns(q, id), opts: admin ? await adOptions(q) : [] }));
  const ad = d.ad;
  if (!ad) notFound();
  const mine = admin || me.sees_all || ad.created_by === me.id;
  return <>
    <div className="top"><div className="stack-s"><h1>{ad.name}</h1><p className="muted small">{ad.number != null && <>تفعيلة {ad.number} · </>}{dayLabel(ad.start_date)} · {ad.created_by_name}{ad.for !== 'client' && ` · ${FOR[ad.for]}`}</p></div><Status ad={ad} /></div>
    <div className="cols">
      {mine ? <AdForm mine={ad.created_by === me.id} who={!admin ? (ad.created_by === me.id ? 'staff' : 'other') : me.private_kind === 'net' ? 'dab3' : 'khaled'} key={`${ad.id}-${ad.swaps[0]?.id ?? ''}`} ad={ad} accounts={d.acc.filter((a) => (a.active && !a.ours) || a.id === ad.ad_account_id)} today={cairoToday()} /> : <div className="card stack">{ad.caption && <p>{ad.caption}</p>}<Figs ad={ad} /><Links ad={ad} editable={false} /></div>}
      <div className="stack" style={{ gap: 18 }}>
        <section className="card stack"><Figs ad={ad} /><Results rows={ad.results} /><Shots ad={ad} editable={mine} replace />{mine && ad.status !== 'done' && <div className="row wrap"><Finish ad={ad} /><SwapAd ad={ad} /></div>}{ad.post_url && <div className="row"><PostLink url={ad.post_url} /></div>}</section>
        <AdNotes ad={ad} me={{ id: me.id, admin }} editable={mine} />
        <Swaps ad={ad} editable={mine} />
        {ad.client_phone && <section className="card"><h2>لينك المتابعة للعميل</h2><ClientLink phone={ad.client_phone} /></section>}
        <section className="card stack"><h2 style={{ margin: 0 }}>{d.camps.length > 1 ? `الحملات على ميتا (${d.camps.length})` : 'الحملة على ميتا'}</h2>{d.camps.length ? d.camps.map((c) => <div key={c.id} className="stack-s"><div className="row between"><b className="small" style={{ overflowWrap: 'anywhere' }}>{c.name}</b><b style={{ whiteSpace: 'nowrap' }}>{money(c.spend)} ج</b></div>
            <div className="row between small muted"><span>{c.results != null && `${money(c.results)} ${RESULT[c.result_type ?? 'other'] ?? RESULT.other}${c.results > 0 ? ` · ${COST[c.result_type ?? 'other'] ?? COST.other} ${price(c.spend / c.results)} ج` : ''}`}</span><span className={`pill ${c.running ? 'active' : ''}`}>{c.running ? 'شغالة' : 'وقفت'}</span></div>
            {admin && <LinkSelect id={c.id} name={c.name} ads={d.opts} value={ad.id} />}</div>)
          : <p className="muted small">لسه متربطتش بحملة. هتتربط لوحدها مع أول شيت.</p>}</section>
        {admin && <div><DeleteAd id={ad.id} name={ad.name} /></div>}
      </div>
    </div>
  </>;
}
