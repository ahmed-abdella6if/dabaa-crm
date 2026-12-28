import Link from 'next/link';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { cairoToday, monthLabel, shiftMonth } from '@/lib/text';

export type SP = Promise<Record<string, string | string[] | undefined>>;
export function readMonth(v: unknown): string | null {
  if (v === 'all') return null;
  return typeof v === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(v) ? v : cairoToday().slice(0, 7);
}
/** شهر بشهر / من الأول */
export function Period({ base, month }: { base: string; month: string | null }) {
  const now = cairoToday().slice(0, 7);
  return (
    <div className="row wrap">
      {month && <div className="month">
        <Link className="btn s icon" href={`${base}?m=${shiftMonth(month, -1)}`} aria-label="الشهر اللي قبله"><ChevronRight size={20} /></Link>
        <b>{monthLabel(month)}</b>
        {month < now ? <Link className="btn s icon" href={`${base}?m=${shiftMonth(month, 1)}`} aria-label="الشهر اللي بعده"><ChevronLeft size={20} /></Link> : <span style={{ width: 44 }} />}
      </div>}
      <div className="seg"><Link href={base} aria-current={month ? 'true' : undefined}>شهر بشهر</Link><Link href={`${base}?m=all`} aria-current={month ? undefined : 'true'}>من الأول</Link></div>
    </div>
  );
}
export const Empty = ({ children }: { children: React.ReactNode }) => <div className="empty"><img src="/mascot.png" alt="" /><div>{children}</div></div>;
