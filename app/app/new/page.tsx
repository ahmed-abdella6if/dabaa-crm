import Link from 'next/link';
import { AdForm, type Prefill } from '@/components/ad';
import { Empty, type SP } from '@/components/bits';
import { requireMember, run } from '@/lib/auth';
import { accounts, looseCampaign, openCampaigns } from '@/lib/data';
import { POST_PREFIX } from '@/lib/match';
import { cairoToday, withoutPhone } from '@/lib/text';

export default async function Page({ searchParams }: { searchParams: SP }) {
  const me = await requireMember(), c = (await searchParams).c;
  const d = await run(async (q) => ({ acc: (await accounts(q)).filter((a) => a.active && !a.ours),
    camp: typeof c !== 'string' || !/^[0-9a-f-]{36}$/i.test(c) ? undefined : me.role === 'admin' ? await looseCampaign(q, c) : (await openCampaigns(q)).find((x) => x.id === c) }));
  let pre: Prefill | undefined;
  if (d.camp) {
    const post = POST_PREFIX.test(d.camp.name), text = withoutPhone(d.camp.name.replace(POST_PREFIX, '')).replace(/^["“”\s]+|["“”\s]+$/g, '');
    pre = { campaign: d.camp.id, title: d.camp.name, name: text.slice(0, 60) || 'إعلان', phone: d.camp.phone ?? '', caption: post ? text : '', account: d.camp.ad_account_id };
  }
  return <><div className="top"><h1>إعلان جديد</h1></div>{d.acc.length ? <AdForm who={me.role === 'staff' ? 'staff' : me.private_kind === 'net' ? 'dab3' : 'khaled'} key={pre?.campaign} accounts={d.acc} today={cairoToday()} pre={pre} />
    : <Empty>{me.role === 'admin' ? <>ضيف حساب إعلاني الأول من <Link className="b" href="/app/team">صفحة الفريق</Link>.</> : 'الإدارة لسه مضافتش حسابات إعلانية.'}</Empty>}</>;
}
