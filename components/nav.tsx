'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { House, Gauge, Megaphone, ReceiptText, PiggyBank, Lock, Users, Phone, Plus, Menu, LogOut } from 'lucide-react';
import { logout } from '@/app/actions';

export const LINKS = [
  ['/app', 'الأساسي', House], ['/app/spend', 'نتائج الصرف', Gauge], ['/app/ours', 'إعلاناتنا', Megaphone],
  ['/app/obligations', 'الالتزامات', ReceiptText], ['/app/savings', 'تحويش', PiggyBank], ['/app/private', 'البرايفت بتاعي', Lock], ['/app/team', 'الفريق', Users],
] as const;
const STAFF = [LINKS[0], ['/app/phones', 'الشيت والأرقام', Phone]] as const;
const VIEWER = [['/watch', 'الإعلانات', Megaphone]] as const;
const cur = (p: string, h: string) => (h === '/app' ? p === '/app' || p.startsWith('/app/ads') : p.startsWith(h)) ? 'page' as const : undefined;

export function Side({ role, name }: { role: 'admin' | 'staff' | 'viewer'; name: string }) {
  const p = usePathname();
  return (
    <aside className="side">
      <div className="brand"><img className="m" src="/mascot.png" alt="" /><img className="w" src="/wordmark.png" alt="Aldab3 Marketing Agency" /></div>
      <nav aria-label="الصفحات">{(role === 'admin' ? LINKS : role === 'staff' ? STAFF : VIEWER).map(([h, t, I]) => <Link key={h} href={h} aria-current={cur(p, h)}><I size={20} />{t}</Link>)}</nav>
      <div className="foot"><p className="small" style={{ padding: '0 13px 4px' }}>{name}</p>
        <form action={logout}><button className="out"><LogOut size={20} />خروج</button></form></div>
    </aside>
  );
}
export function Bottom({ admin }: { admin: boolean }) {
  const p = usePathname();
  return (
    <nav className="bottom" aria-label="الصفحات">
      <Link href="/app" aria-current={cur(p, '/app')}><House size={22} />الأساسي</Link>
      {admin && <Link href="/app/spend" aria-current={cur(p, '/app/spend')}><Gauge size={22} />الصرف</Link>}
      <Link className="add" href="/app/new" aria-label="ضيف إعلان"><Plus size={28} /></Link>
      {admin && <Link href="/app/private" aria-current={cur(p, '/app/private')}><Lock size={22} />البرايفت</Link>}
      {!admin && <Link href="/app/phones" aria-current={cur(p, '/app/phones')}><Phone size={22} />الشيت</Link>}
      <Link href="/app/more" aria-current={cur(p, '/app/more')}><Menu size={22} />المزيد</Link>
    </nav>
  );
}
export function More({ admin, name }: { admin: boolean; name: string }) {
  return (
    <div className="card list">
      {admin && LINKS.filter(([h]) => !['/app', '/app/spend', '/app/private'].includes(h)).map(([h, t, I]) => <Link key={h} href={h} className="row b"><I size={22} />{t}</Link>)}
      <form action={logout} className="row between"><span className="muted">{name}</span><button className="btn s"><LogOut size={18} />خروج</button></form>
    </div>
  );
}
