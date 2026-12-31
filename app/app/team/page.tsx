import { Download } from 'lucide-react';
import { AccountForm, ClaudeLink, CopyLink, Password, ShotsExport, StaffForm, Toggle, Whatsapp } from '@/components/team';
import { requireAdmin, run } from '@/lib/auth';
import { accounts } from '@/lib/data';
import { asSystem } from '@/lib/db';
import { cairoToday, monthLabel, shiftMonth, timeLabel } from '@/lib/text';
export default async function Page() {
  const me = await requireAdmin(), dab3 = me.private_kind === 'net';
  const d = await run(async (q) => ({ acc: await accounts(q), wa: (await q<{ whatsapp: string | null }>('select whatsapp from app.settings'))[0]?.whatsapp ?? null, log: dab3 ? await q<{ id: string; what: string; at: string }>(`select id::text as id, what, to_char(at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS"Z"') as at from app.claude_log order by id desc limit 20`) : [], staff: await q<any>(`select id, role, name, slug, phone, sees_all, active from app.members where role in ('staff','viewer') order by active desc, created_at`) }));
  const [t] = await asSystem((q) => q<{ used: string | null }>(`select to_char(last_used_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS"Z"') as used from app.claude_tokens where revoked_at is null and created_by = $1`, [me.id]));
  const now = cairoToday().slice(0, 7);
  return <>
    <div className="top"><h1>الفريق</h1><StaffForm /></div>
    <div className="cols">
      <div className="stack" style={{ gap: 18 }}>
        <section className="card"><h2>الموظفين والمشاهدين</h2>{d.staff.length ? <div className="list">{d.staff.map((m: any) => <div key={m.id} className="row wrap between"><div><p className="b">{m.name} {!m.active && <span className="pill red">متوقف</span>} {m.role === 'viewer' && <span className="pill new">مشاهد</span>} {m.sees_all && <span className="pill">يعدّل الكل</span>}</p><p className="small muted ltr" style={{ textAlign: 'end' }}>/{m.slug} · {m.phone}</p></div>
          <div className="row"><CopyLink path={`/${m.slug}`} /><StaffForm m={m} /><Toggle id={m.id} active={m.active} what="staff" /></div></div>)}</div> : <p className="muted">ضيف أول موظف، وانسخ له اللينك بتاعه.</p>}</section>
        <section className="card stack"><h2 style={{ margin: 0 }}>الحسابات الإعلانية</h2><AccountForm /><div className="list">{d.acc.map((a) => <div key={a.id} className="row between"><span><bdi className="b">{a.name}</bdi> {a.ours && <span className="pill">إعلاناتنا</span>} {!a.active && <span className="pill red">متوقف</span>}</span><Toggle id={a.id} active={a.active} what="account" /></div>)}</div></section>
      </div>
      <div className="stack" style={{ gap: 18 }}>
        <section className="card stack"><h2 style={{ margin: 0 }}>واتساب الشركة</h2><p className="muted small">لما العميل يطلب يوقف إعلانه أو يزوّد ميزانيته، رسالته بتروح على الرقم ده.{!d.wa && <b className="bad"> من غيره الاختيارات مش بتظهر للعميل.</b>}</p><Whatsapp value={d.wa} /></section>
        {dab3 && <section className="card stack"><h2 style={{ margin: 0 }}>كلود</h2><p className="muted small">اسأله عن أي حاجة في الشركة أو في البرايفت بتاعك، ويرفع الشيت ويسجّل ويعدّل بعد موافقتك. مبيشوفش برايفت خالد، ومبيمسحش حاجة.{t?.used && <> آخر استخدام {timeLabel(t.used)}.</>}</p>
          <p className="alert e">اللينك ده زي الباسورد بتاعك: اللي معاه يشوف فلوس الشركة والبرايفت بتاعك. متبعتوش لحد.</p><ClaudeLink exists={!!t} />
          {d.log.length > 0 && <details><summary>آخر اللي كلود عمله</summary><div className="list">{d.log.map((l) => <div key={l.id}><p style={{ overflowWrap: 'anywhere' }}>{l.what}</p><p className="small muted">{timeLabel(l.at)}</p></div>)}</div></details>}</section>}
        <section className="card stack"><h2 style={{ margin: 0 }}>نسخة احتياطية</h2><a className="btn s" href="/api/export" download><Download size={17} />نزّل الأرقام إكسل</a>{[0, -1].map((k) => <ShotsExport key={k} month={shiftMonth(now, k)} label={`اسكرينات ${monthLabel(shiftMonth(now, k))}`} />)}</section>
        <section className="card stack"><h2 style={{ margin: 0 }}>الباسورد بتاعي</h2><Password /></section>
      </div>
    </div>
  </>;
}
