import { currentMember } from '@/lib/auth';
import { asMember } from '@/lib/db';

// نسخة الأرقام (إكسل) وقايمة اسكرينات الشهر. بصلاحية اللي داخل، فالبرايفت بتاع التاني مبيطلعش
export async function GET(req: Request) {
  const me = await currentMember();
  if (me?.role !== 'admin') return new Response(null, { status: 404 });
  const month = new URL(req.url).searchParams.get('shots');
  if (month) {
    const rows = await asMember(me.id, (q) => q<{ id: string; kind: string; day: string; label: string; path: string }>(`select f.id, f.kind, to_char(f.created_at at time zone 'Africa/Cairo','YYYY-MM-DD') as day,
      case when f.kind='private' then coalesce((select 'برايفت ' || name from app.private_entries p where p.id=f.private_entry_id),'برايفت') else (select number || ' ' || name from app.ads a where a.id=f.ad_id) end as label, f.path
      from app.files f where to_char(f.created_at at time zone 'Africa/Cairo','YYYY-MM')=$1 order by f.created_at`, [month]));
    const T: Record<string, string> = { activation: 'التفعيل', transfer: 'التحويل', withdrawal: 'السحب', swap: 'وقف القديم', private: '' };
    return Response.json(rows.map((r, i) => ({ id: r.id, name: `${r.day} ${r.label} ${T[r.kind]} ${i + 1}`.replace(/[\\/:*?"<>|\r\n]+/g, '-').replace(/\s+/g, ' ') + '.' + r.path.split('.').pop() })));
  }
  const sheets: [string, string][] = [
    ['الإعلانات', `select number as "التفعيلة", name as "الحملة", client_phone as "التليفون", case client_type when 'new' then 'جديد' else 'قديم' end as "العميل", start_date::text as "بدأ", days as "أيام",
      case status when 'active' then 'نشط' when 'waiting' then 'منتظر السحب' else 'خالص' end as "الحالة", case when owner_id is not null then app.member_name(owner_id) when line = 'main' then 'الرقم الأساسي' when line = 'menna' then 'رقم منة' else 'الشركة' end as "تبع مين", transferred as "محول", net as "الصافي", spend as "صرف", profit as "المكسب", account_name as "الحساب", created_by_name as "الموظف", caption as "الكابشن", post_url as "اللينك" from app.ads_v order by number`],
    ['إعلانات اتبدلت', `select v.number as "التفعيلة", (s.at at time zone 'Africa/Cairo')::date::text as "اتبدّل يوم", s.name as "الإعلان القديم", s.spend::float8 as "القديم صرف", v.name as "الإعلان دلوقتي", s.post_url as "لينك القديم" from app.ad_swaps s join app.ads_v v on v.id=s.ad_id order by s.at`],
    ['ملاحظات', `select v.number as "التفعيلة", v.name as "الإعلان", (n.at at time zone 'Africa/Cairo')::date::text as "التاريخ", app.member_name(n.created_by) as "مين كتبها", n.body as "الملاحظة", (select string_agg(app.member_name(r.member_id), ' و') from app.note_reviews r where r.note_id=n.id) as "راجعها" from app.ad_notes n join app.ads_v v on v.id=n.ad_id order by n.at`],
    ['إعلاناتنا', 'select date::text as "التاريخ", name as "الاسم", campaign_name as "الحملة", spend::float8 as "اتدفع" from app.our_ads order by date'],
    ['الالتزامات', 'select date::text as "التاريخ", name as "الاسم", amount::float8 as "المبلغ" from app.obligations order by date'],
    ['تحويش', 'select date::text as "التاريخ", person as "مين", amount::float8 as "المبلغ" from app.savings order by date'],
    ['البرايفت بتاعي', 'select date::text as "التاريخ", ends_on::text as "الانتهاء", name as "الاسم", net::float8 as "الصافي", transferred::float8 as "حول", spent::float8 as "صرف" from app.private_entries order by date'],
    ['شيت البرايفت', `select account as "الحساب", name as "الحملة", case when running then 'شغالة' else 'وقفت' end as "الحالة", spend::float8 as "صرف", results::float8 as "النتايج" from app.private_campaigns order by running desc, spend desc`],
  ];
  const { default: write } = await import('write-excel-file/node');
  const data = await asMember(me.id, async (q) => {
    const out = [];
    for (const [sheet, sql] of sheets) {
      const rows = await q(sql);
      const cols = rows[0] ? Object.keys(rows[0]) : ['مفيش بيانات'];
      out.push({ sheet, data: [cols.map((value) => ({ value, fontWeight: 'bold' as const })), ...rows.map((r) => cols.map((c) => ({ value: r[c] ?? undefined })))], columns: cols.map(() => ({ width: 16 })) });
    }
    return out;
  });
  const buf = await write(data as any).toBuffer();
  return new Response(new Uint8Array(buf), { headers: { 'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'Content-Disposition': `attachment; filename="aldab3-${new Date().toISOString().slice(0, 10)}.xlsx"` } });
}
