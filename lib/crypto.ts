import { createHash, randomBytes, scrypt as _scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const scrypt = promisify(_scrypt) as (p: string, s: Buffer, n: number) => Promise<Buffer>;

export const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');
export const newToken = () => randomBytes(32).toString('base64url');

export async function hashPassword(p: string) {
  const salt = randomBytes(16);
  return `${salt.toString('hex')}:${(await scrypt(p, salt, 64)).toString('hex')}`;
}

export async function checkPassword(p: string, stored: string) {
  const [salt, hash] = stored.split(':');
  const got = await scrypt(p, Buffer.from(salt, 'hex'), 64);
  return timingSafeEqual(got, Buffer.from(hash, 'hex'));
}
