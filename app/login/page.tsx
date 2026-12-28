import { redirect } from 'next/navigation';
import { AdminLogin, Door } from '@/components/door';
import { currentMember } from '@/lib/auth';
export default async function Page() { if (await currentMember()) redirect('/app'); return <Door><AdminLogin /></Door>; }
