// الاسكرينات: Supabase Storage (bucket مقفول) لما يكون متظبط، وفولدر .data على الجهاز من غيره
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

export const BUCKET = 'screenshots';
const local = join(process.env.DATA_DIR ?? join(process.cwd(), '.data'), 'files');

export function supabase() {
  const url = process.env.SUPABASE_URL, key = process.env.SUPABASE_SECRET_KEY;
  if (url && key) return { url: url.replace(/\/$/, ''), headers: { apikey: key, Authorization: `Bearer ${key}` } };
  if (process.env.VERCEL) throw new Error('SUPABASE_URL و SUPABASE_SECRET_KEY مش متظبطين');
  return null;
}

export async function putFile(path: string, data: Uint8Array, mime: string) {
  const s = supabase();
  if (!s) {
    await mkdir(dirname(join(local, path)), { recursive: true });
    return writeFile(join(local, path), data);
  }
  const r = await fetch(`${s.url}/storage/v1/object/${BUCKET}/${path}`, {
    method: 'POST', headers: { ...s.headers, 'Content-Type': mime }, body: Buffer.from(data) });
  if (!r.ok) throw new Error(`storage ${r.status}: ${await r.text()}`);
}

export async function getFile(path: string): Promise<Uint8Array> {
  const s = supabase();
  if (!s) return readFile(join(local, path));
  const r = await fetch(`${s.url}/storage/v1/object/authenticated/${BUCKET}/${path}`, { headers: s.headers, cache: 'no-store' });
  if (!r.ok) throw new Error(`storage ${r.status}`);
  return new Uint8Array(await r.arrayBuffer());
}
