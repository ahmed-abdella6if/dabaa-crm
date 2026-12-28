import { randomUUID } from 'node:crypto';
import { revalidatePath } from 'next/cache';
import { currentMember } from '@/lib/auth';
import { asMember } from '@/lib/db';
import { putFile } from '@/lib/storage';

function sniff(b: Uint8Array) {
  if (b[0] === 0xff && b[1] === 0xd8) return ['image/jpeg', 'jpg'];
  if (b[0] === 0x89 && b[1] === 0x50) return ['image/png', 'png'];
  if (Buffer.from(b.subarray(8, 12)).toString() === 'WEBP') return ['image/webp', 'webp'];
  return null;
}

export async function POST(req: Request) {
  const me = await currentMember();
  if (!me) return Response.json({ error: 'سجّل دخولك تاني.' }, { status: 401 });
  const f = await req.formData();
  const kind = String(f.get('kind')), target = String(f.get('target')), file = f.get('file');
  if (!['activation', 'transfer', 'withdrawal', 'private', 'swap'].includes(kind) || !/^[0-9a-f-]{36}$/i.test(target) || !(file instanceof File))
    return Response.json({ error: 'بيانات ناقصة.' }, { status: 400 });
  if (file.size > 4_000_000) return Response.json({ error: 'الصورة كبيرة.' }, { status: 413 });
  const data = new Uint8Array(await file.arrayBuffer());
  const type = sniff(data);
  if (!type) return Response.json({ error: 'الملف ده مش صورة.' }, { status: 415 });
  const priv = kind === 'private';
  const path = `${priv ? 'private' : 'ads'}/${target}/${kind}-${randomUUID()}.${type[1]}`;
  try {
    // السطر الأول: لو مش مسموحله الداتابيز هترفض قبل ما الصورة تترفع
    await asMember(me.id, async (q) => {
      if (priv && !(await q('select 1 from app.private_entries where id=$1', [target])).length) throw Object.assign(new Error('denied'), { code: '42501' });
      await q('insert into app.files (kind, ad_id, private_entry_id, owner_id, path, mime) values ($1,$2,$3,$4,$5,$6)',
        [kind, priv ? null : target, priv ? target : null, priv ? me.id : null, path, type[0]]);
      await putFile(path, data, type[0]);
    });
  } catch (e: any) {
    if (e?.code === '42501') return Response.json({ error: 'مش مسموحلك.' }, { status: 403 });
    console.error(e);
    return Response.json({ error: 'الصورة متحفظتش. جرب تاني.' }, { status: 500 });
  }
  revalidatePath('/app', 'layout');
  return Response.json({ ok: true });
}
