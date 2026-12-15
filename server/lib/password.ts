import { timingSafeEqual } from 'node:crypto';
import bcrypt from 'bcryptjs';

const SALT_ROUNDS = 10;

export function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, SALT_ROUNDS);
}

export function isPasswordHash(value: string): boolean {
  return /^\$2[aby]\$\d{2}\$/.test(value);
}

export interface PasswordCheck {
  ok: boolean;
  /** True for accounts created before hashing: the stored value is still plain text. */
  needsRehash: boolean;
}

export async function checkPassword(password: string, stored: string): Promise<PasswordCheck> {
  if (isPasswordHash(stored)) {
    return { ok: await bcrypt.compare(password, stored), needsRehash: false };
  }
  const given = Buffer.from(password);
  const expected = Buffer.from(stored);
  const ok = given.length === expected.length && timingSafeEqual(given, expected);
  return { ok, needsRehash: ok };
}
