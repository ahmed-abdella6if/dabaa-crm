// مدخل كلود (MCP): بيقدر يحدّث أرقام حملات الوكالة بس. ملوش أي طريق للبرايفت ولا للفلوس.
import { sha256 } from '@/lib/crypto';
import { asSystem } from '@/lib/db';
import { ingest } from '@/lib/ingest';
import { parseCsv, SheetError } from '@/lib/sheet';

const TOOLS = [
  { name: 'list_ad_accounts', description: 'أسماء الحسابات الإعلانية المتسجلة في الموقع، وآخر مرة كل حساب اتحدث.',
    inputSchema: { type: 'object', properties: {} }, annotations: { readOnlyHint: true } },
  { name: 'upload_ads_report',
    description: 'يحدّث أرقام الحملات في موقع Aldab3 من ملف Ads Manager (تبويب Campaigns، والمدة Maximum). ابعت محتوى الملف كله CSV زي ما هو، بكل الحملات ومن غير تعديل في الأسماء أو الأرقام. ' +
      'لو الملف xlsx حوّله CSV. الأعمدة المطلوبة: Campaign name و Amount spent. ومعاهم لو موجودين: Campaign delivery, Results, Result indicator, Reach, Impressions, Reporting ends, Campaign ID, Campaign budget, Campaign budget type, Ad set budget, Ad set budget type, Starts, Ends. أي عمود تاني ممكن يتشال.',
    inputSchema: { type: 'object', required: ['ad_account', 'csv'], properties: {
      ad_account: { type: 'string', description: 'اسم الحساب الإعلاني زي ما بيرجع من list_ad_accounts' },
      csv: { type: 'string', description: 'محتوى الملف CSV، أول سطر فيه أسماء الأعمدة' } } } },
];

async function call(name: string, args: any): Promise<string> {
  const accounts = await asSystem((q) => q<{ id: string; name: string; last: string | null }>(
    `select a.id, a.name, to_char(max(u.at) at time zone 'Africa/Cairo', 'YYYY-MM-DD HH24:MI') as last
     from app.ad_accounts a left join app.sheet_uploads u on u.ad_account_id = a.id where a.active group by a.id order by a.name`));
  if (name === 'list_ad_accounts') return JSON.stringify(accounts.map(({ name, last }) => ({ name, last_update: last })));
  if (name !== 'upload_ads_report') throw new SheetError('أداة مش معروفة.');
  const want = String(args?.ad_account ?? '').trim().toLowerCase();
  const acc = accounts.find((a) => a.name.trim().toLowerCase() === want);
  if (!acc) throw new SheetError(`الحساب الإعلاني ده مش متسجل. المتاح: ${accounts.map((a) => a.name).join('، ')}`);
  const sheet = parseCsv(String(args?.csv ?? ''));
  const r = await asSystem((q) => ingest(q, sheet, acc.id, 'claude', null));
  return `تم تحديث ${acc.name}: ${r.campaigns} حملة، مربوط ${r.matched}، مش متسجل ${r.unmatched} (منهم ${r.no_phone} من غير رقم عميل صحيح في الاسم)، محتاج يتقفل ${r.to_close}.` +
    (r.dataUntil ? ` الأرقام لحد ${r.dataUntil}.` : '');
}

export async function POST(req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const [ok] = await asSystem((q) => q('update app.claude_tokens set last_used_at=now() where token_hash=$1 and revoked_at is null returning 1', [sha256(token)]));
  if (!ok) return new Response(null, { status: 404 });
  const msg = await req.json().catch(() => null);
  if (!msg || Array.isArray(msg) || typeof msg.method !== 'string')
    return Response.json({ jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Invalid Request' } }, { status: 400 });
  if (msg.id === undefined) return new Response(null, { status: 202 });
  const reply = (result: unknown) => Response.json({ jsonrpc: '2.0', id: msg.id, result });
  switch (msg.method) {
    case 'initialize': return reply({
      protocolVersion: ['2025-11-25', '2025-06-18', '2025-03-26'].includes(msg.params?.protocolVersion) ? msg.params.protocolVersion : '2025-06-18',
      capabilities: { tools: {} }, serverInfo: { name: 'Aldab3', version: '1.0.0' } });
    case 'ping': return reply({});
    case 'tools/list': return reply({ tools: TOOLS });
    case 'tools/call': try {
      return reply({ content: [{ type: 'text', text: await call(msg.params?.name, msg.params?.arguments) }] });
    } catch (e) {
      if (!(e instanceof SheetError)) console.error(e);
      return reply({ isError: true, content: [{ type: 'text', text: e instanceof SheetError ? e.message : 'حصل خطأ في الموقع. جرب تاني.' }] });
    }
    default: return Response.json({ jsonrpc: '2.0', id: msg.id, error: { code: -32601, message: 'Method not found' } });
  }
}
export const GET = () => new Response(null, { status: 405, headers: { Allow: 'POST' } });
