// مدخل كلود (MCP). بيشتغل بصلاحية ضبع بس، والأدوات نفسها في lib/claude.ts
import { callTool, claudeOwner, INSTRUCTIONS, TOOLS } from '@/lib/claude';
import { sha256 } from '@/lib/crypto';
import { asMember, asSystem } from '@/lib/db';
import { SheetError } from '@/lib/sheet';

export async function POST(req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const who = await asSystem((q) => claudeOwner(q, sha256(token)));
  if (!who) return new Response(null, { status: 404 });
  const msg = await req.json().catch(() => null);
  if (!msg || Array.isArray(msg) || typeof msg.method !== 'string')
    return Response.json({ jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Invalid Request' } }, { status: 400 });
  if (msg.id === undefined) return new Response(null, { status: 202 });
  const reply = (result: unknown) => Response.json({ jsonrpc: '2.0', id: msg.id, result });
  switch (msg.method) {
    case 'initialize': return reply({
      protocolVersion: ['2025-11-25', '2025-06-18', '2025-03-26'].includes(msg.params?.protocolVersion) ? msg.params.protocolVersion : '2025-06-18',
      capabilities: { tools: {} }, serverInfo: { name: 'Aldab3', version: '2.0.0' }, instructions: INSTRUCTIONS });
    case 'ping': return reply({});
    case 'tools/list': return reply({ tools: TOOLS });
    case 'tools/call': try {
      return reply({ content: [{ type: 'text', text: await callTool(String(msg.params?.name), msg.params?.arguments, { who, me: (fn) => asMember(who.id, fn), sys: (fn) => asSystem(fn) }) }] });
    } catch (e) {
      if (!(e instanceof SheetError)) console.error(e);
      return reply({ isError: true, content: [{ type: 'text', text: e instanceof SheetError ? e.message : 'حصل خطأ في الموقع. جرب تاني.' }] });
    }
    default: return Response.json({ jsonrpc: '2.0', id: msg.id, error: { code: -32601, message: 'Method not found' } });
  }
}
export const GET = () => new Response(null, { status: 405, headers: { Allow: 'POST' } });
