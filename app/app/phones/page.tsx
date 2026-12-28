import { Empty } from '@/components/bits';
import { CampaignPhone, SheetHelp, SheetUpload } from '@/components/spend';
import { requireMember, run } from '@/lib/auth';
import { loosePhones, sheetAccounts } from '@/lib/data';
import { badPhoneIn } from '@/lib/text';

export default async function Page() {
  await requireMember();
  const { list, accounts } = await run(async (q) => ({ list: await loosePhones(q), accounts: await sheetAccounts(q) })), missing = list.filter((c) => !c.phone).length;
  return <>
    <div className="top"><div><h1>الشيت والأرقام</h1><p className="muted small">ارفع شيت Ads Manager، وبعدها صلّح أرقام العملاء الناقصة أو الغلط.</p></div>
      {list.length > 0 && <span className={`pill ${missing ? 'red' : 'active'}`}>{missing ? `${missing} محتاجين رقم` : 'كل الحملات عليها أرقام'}</span>}</div>
    <section className="card stack" style={{ maxWidth: 760, marginBottom: 18 }}>{accounts.length ? <SheetUpload accounts={accounts} /> : <p>مفيش حساب إعلاني لسه. اطلب من الأدمن يضيفه.</p>}<SheetHelp /></section>
    <section className="card" style={{ maxWidth: 760 }}><h2>أرقام العملاء</h2>{list.length ? <div className="list">{list.map((c) => <div key={c.id} className="stack-s">
      <b style={{ overflowWrap: 'anywhere' }}>{c.name}</b><bdi className="small muted">{c.account}</bdi>
      <CampaignPhone id={c.id} name={c.name} phone={c.phone} fixed={c.fixed} bad={badPhoneIn(c.name)} /></div>)}</div>
      : <Empty>مفيش حملات محتاجة رقم دلوقتي.</Empty>}</section>
  </>;
}
