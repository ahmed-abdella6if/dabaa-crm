// يجهز Supabase: الجداول ومكان الاسكرينات. شغّله: node --env-file=.env.local ... أو npm run migrate والمتغيرات متظبطة
import { migrate, openRemote } from '../lib/db.ts';
import { BUCKET, supabase } from '../lib/storage.ts';
const url = process.env.DATABASE_URL;
if (!url) throw new Error('DATABASE_URL مش موجود');
const db = await openRemote(url);
console.log('migrations:', await migrate(db));
await db.close();
const s = supabase();
if (!s) throw new Error('SUPABASE_URL و SUPABASE_SECRET_KEY مش موجودين');
const r = await fetch(`${s.url}/storage/v1/bucket`, { method: 'POST', headers: { ...s.headers, 'Content-Type': 'application/json' },
  body: JSON.stringify({ id: BUCKET, name: BUCKET, public: false, file_size_limit: 4_000_000 }) });
const body = await r.text();
if (!r.ok && !/exist|duplicate/i.test(body)) throw new Error(body);
console.log('storage: ok');
