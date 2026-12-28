// لينك اختيار الباسورد: بيشتغل مرة واحدة ولمدة 7 أيام
import { hashPassword, newToken, sha256 } from './crypto.ts';
import type { Q } from './db.ts';

/** يعمل الحساب لو مش موجود، ولينك جديد ليه. الباسورد القديم بيفضل شغال لحد ما يختار الجديد */
export async function inviteAdmin(q: Q, name: string, email: string, kind: string): Promise<string> {
  const [m] = await q<{ id: string }>(`insert into app.members (role, name, email, password_hash, private_kind) values ('admin',$1,$2,$3,$4)
    on conflict (email) do update set name = excluded.name, private_kind = excluded.private_kind returning id`,
  [name, email.trim().toLowerCase(), await hashPassword(newToken()), kind]);
  const token = newToken();
  await q('delete from app.password_links where member_id = $1', [m.id]);
  await q('insert into app.password_links (token_hash, member_id) values ($1, $2)', [sha256(token), m.id]);
  return token;
}
export const invited = async (q: Q, token: string) => (await q<{ id: string; name: string; email: string }>(`select m.id, m.name, m.email
  from app.password_links l join app.members m on m.id = l.member_id where l.token_hash = $1 and l.expires_at > now() and m.active and m.role = 'admin'`, [sha256(token)]))[0];

/** بيرجع الحساب لو اللينك لسه شغال، وبعدها اللينك بيقف */
export async function usePasswordLink(q: Q, token: string, hash: string): Promise<string | null> {
  const [l] = await q<{ member_id: string }>('delete from app.password_links where token_hash = $1 and expires_at > now() returning member_id', [sha256(token)]);
  if (!l) return null;
  const [m] = await q<{ id: string }>(`update app.members set password_hash = $2 where id = $1 and role = 'admin' and active returning id`, [l.member_id, hash]);
  if (!m) return null;
  await q('delete from app.sessions where member_id = $1', [m.id]);
  return m.id;
}
