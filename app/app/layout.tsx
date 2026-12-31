import { Bottom, Side } from '@/components/nav';
import { PasteHost } from '@/components/paste';
import { requireMember } from '@/lib/auth';
export const dynamic = 'force-dynamic';
export default async function Layout({ children }: { children: React.ReactNode }) {
  const me = await requireMember(), admin = me.role === 'admin';
  return <div className="shell"><Side role={me.role} name={me.name} />
    <div><header className="mobile-top"><img className="w" src="/wordmark.png" alt="Aldab3 Marketing Agency" /><img className="m" src="/mascot.png" alt="" /></header>
      <main className="main">{children}</main></div><Bottom admin={admin} /><PasteHost /></div>;
}
