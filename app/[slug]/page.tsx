import { notFound, redirect } from 'next/navigation';
import { Door, StaffLogin } from '@/components/door';
import { currentMember } from '@/lib/auth';
import { asSystem } from '@/lib/db';

export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  const slug = (await params).slug.toLowerCase();
  if (!/^[a-z0-9-]{2,30}$/.test(slug)) notFound();
  const [m] = await asSystem((q) => q<{ name: string }>(`select name from app.members where slug=$1 and role in ('staff','viewer') and active`, [slug]));
  if (!m) notFound();
  if ((await currentMember())?.slug === slug) redirect('/app');
  return <Door><StaffLogin slug={slug} name={m.name} /></Door>;
}
