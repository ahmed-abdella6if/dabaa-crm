import { More } from '@/components/nav';
import { requireMember } from '@/lib/auth';
export default async function Page() { const me = await requireMember(); return <><div className="top"><h1>المزيد</h1></div><More admin={me.role === 'admin'} name={me.name} /></>; }
