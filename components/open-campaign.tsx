import Link from 'next/link';
import { Plus } from 'lucide-react';
import type { OpenCampaign } from '@/lib/data';
import { money } from '@/lib/text';
import { ClientLink } from './ad';
import { Results } from './results';

/** حملة شغالة اتسجل رقمها، ولسه متكتبش العميل محول كام */
export function OpenCard({ c }: { c: OpenCampaign }) {
  return (
    <article className="card ad">
      <div className="row wrap"><span className="pill active">شغال على ميتا</span><span className="pill waiting">ناقص المحول والصافي</span></div>
      <div><h3>{c.name}</h3><p className="muted small"><bdi>{c.account}</bdi> · العميل <bdi className="ltr">{c.phone}</bdi></p></div>
      <dl className="figs"><div><dt>صرف</dt><dd>{money(c.spend)}</dd></div></dl>
      {c.results != null && <Results rows={[{ type: c.result_type, results: c.results, cost: c.results > 0 ? c.spend / c.results : null }]} />}
      <p className="muted small">العميل يقدر يتابعه برقمه. مش داخل في الحسابات لحد ما تكمّل بياناته.</p>
      <Link className="btn p" href={`/app/new?c=${c.id}`}><Plus size={18} />كمّل بياناته</Link>
      <ClientLink phone={c.phone} />
    </article>
  );
}
