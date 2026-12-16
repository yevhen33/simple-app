import { timingSafeEqual } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { HttpError } from './httpError.ts';
import { LIMITS } from './limits.ts';

const SALT_ROUNDS = 10;

/** Rules for a password being set (sign-up, change); logins still accept older, shorter ones. */
export function requireValidNewPassword(password: string): void {
  if ([...password].length < LIMITS.passwordMinChars) {
    throw new HttpError(400, `Password must be at least ${LIMITS.passwordMinChars} characters`);
  }
  if (Buffer.byteLength(password) > LIMITS.passwordMaxBytes) {
    throw new HttpError(400, `Password must be at most ${LIMITS.passwordMaxBytes} bytes`);
  }
}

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
