import Link from 'next/link';
import { Door, SetPassword } from '@/components/door';
import { asSystem } from '@/lib/db';
import { invited } from '@/lib/invite';

export default async function Page({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const m = await asSystem((q) => invited(q, token));
  return <Door>{m ? <SetPassword token={token} name={m.name} email={m.email} />
    : <div className="stack"><h1>اللينك ده مش شغال</h1><p className="muted">ممكن يكون اتستخدم قبل كده أو وقته خلص. لو اخترت الباسورد، ادخل بيه. لو لأ، اطلب لينك جديد.</p><Link className="btn p" href="/login">صفحة الدخول</Link></div>}</Door>;
}
