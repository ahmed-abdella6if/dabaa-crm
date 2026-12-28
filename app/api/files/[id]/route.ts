import { currentMember } from '@/lib/auth';
import { asMember } from '@/lib/db';
import { getFile } from '@/lib/storage';

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const me = await currentMember();
  const { id } = await params;
  if (!me || !/^[0-9a-f-]{36}$/i.test(id)) return new Response(null, { status: 404 });
  const [f] = await asMember(me.id, (q) => q<{ path: string; mime: string }>('select path, mime from app.files where id=$1', [id]));
  if (!f) return new Response(null, { status: 404 });
  return new Response(Buffer.from(await getFile(f.path)), {
    headers: { 'Content-Type': f.mime, 'Cache-Control': 'private, max-age=3600', 'Content-Security-Policy': "default-src 'none'" } });
}
