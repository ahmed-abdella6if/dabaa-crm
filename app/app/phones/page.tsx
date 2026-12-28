import { Empty } from '@/components/bits';
import { CampaignPhone } from '@/components/spend';
import { requireMember, run } from '@/lib/auth';
import { loosePhones } from '@/lib/data';
import { badPhoneIn } from '@/lib/text';

export default async function Page() {
  await requireMember();
  const list = await run(loosePhones), missing = list.filter((c) => !c.phone).length;
  return <>
    <div className="top"><div><h1>أرقام العملاء</h1><p className="muted small">العميل بيشوف إعلانه بالرقم المكتوب في اسم الحملة. لو ناقص أو غلط صلّحه من هنا.</p></div>
      {list.length > 0 && <span className={`pill ${missing ? 'red' : 'active'}`}>{missing ? `${missing} محتاجين رقم` : 'كل الحملات عليها أرقام'}</span>}</div>
    <section className="card" style={{ maxWidth: 760 }}>{list.length ? <div className="list">{list.map((c) => <div key={c.id} className="stack-s">
      <b style={{ overflowWrap: 'anywhere' }}>{c.name}</b><bdi className="small muted">{c.account}</bdi>
      <CampaignPhone id={c.id} name={c.name} phone={c.phone} fixed={c.fixed} bad={badPhoneIn(c.name)} /></div>)}</div>
      : <Empty>مفيش حملات محتاجة رقم دلوقتي.</Empty>}</section>
  </>;
}
