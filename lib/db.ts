// طبقة واحدة للداتابيز: Supabase Postgres لما DATABASE_URL موجود، و PGlite على الجهاز من غيره.
import { mkdirSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

export type Q = <T = Record<string, any>>(text: string, params?: unknown[]) => Promise<T[]>;
export type Backend = { tx<T>(fn: (q: Q) => Promise<T>): Promise<T>; exec(sql: string): Promise<void>; close(): Promise<void> };

const migrationsDir = join(process.cwd(), 'supabase', 'migrations');

export async function migrate(db: Backend) {
  await db.exec('create table if not exists public.app_migrations (name text primary key, at timestamptz default now())');
  await db.exec('alter table public.app_migrations enable row level security');
  const done = new Set((await db.tx((q) => q<{ name: string }>('select name from public.app_migrations'))).map((r) => r.name));
  const ran: string[] = [];
  for (const name of readdirSync(migrationsDir).filter((f) => f.endsWith('.sql')).sort()) {
    if (done.has(name)) continue;
    const sql = readFileSync(join(migrationsDir, name), 'utf8');
    await db.exec(`begin;\n${sql}\ninsert into public.app_migrations(name) values ('${name}');\ncommit;`);
    ran.push(name);
  }
  return ran;
}

export async function openLocal(dir?: string): Promise<Backend> {
  const { PGlite } = await import('@electric-sql/pglite');
  if (dir) mkdirSync(dir, { recursive: true });
  const pg = await PGlite.create(dir ? join(dir, 'pg') : undefined);
  const db: Backend = {
    tx: (fn) => pg.transaction((t) => fn(async (text, params) => (await t.query(text, params as any[])).rows as any)) as any,
    exec: async (sql) => void (await pg.exec(sql)),
    close: () => pg.close(),
  };
  await migrate(db);
  return db;
}

export async function openRemote(url: string): Promise<Backend> {
  const { default: postgres } = await import('postgres');
  // prepare: false عشان الـ transaction pooler بتاع Supabase
  const local = /@(localhost|127\.0\.0\.1)[:/]/.test(url);
  const sql = postgres(url, { ssl: local ? false : 'require', prepare: false, max: 5, idle_timeout: 20 });
  return {
    tx: (fn) => sql.begin((t) => fn(async (text, params) => [...(await t.unsafe(text, (params ?? []) as any[]))] as any)) as any,
    exec: async (text) => void (await sql.unsafe(text)),
    close: () => sql.end(),
  };
}

const g = globalThis as unknown as { __db?: Promise<Backend> };

export function getDb(): Promise<Backend> {
  if (!g.__db) {
    const url = process.env.DATABASE_URL;
    if (!url && process.env.VERCEL) throw new Error('DATABASE_URL مش متظبط');
    g.__db = (url ? openRemote(url) : openLocal(process.env.DATA_DIR ?? join(process.cwd(), '.data'))).catch((e) => {
      g.__db = undefined;
      throw e;
    });
  }
  return g.__db;
}

/** صلاحية كاملة: للدخول، وصفحة العميل، وقراءة الشيت. متستخدمهاش في صفحات الفريق. */
export async function asSystem<T>(fn: (q: Q) => Promise<T>, db?: Backend): Promise<T> {
  return (db ?? (await getDb())).tx(fn);
}

/** كل حاجة بيعملها حد من الفريق لازم تعدي من هنا، والـ RLS بتطبق صلاحياته. */
export async function asMember<T>(memberId: string, fn: (q: Q) => Promise<T>, db?: Backend): Promise<T> {
  return (db ?? (await getDb())).tx(async (q) => {
    await q("select set_config('app.member_id', $1, true)", [memberId]);
    await q('set local role app_user');
    return fn(q);
  });
}
