import { createHash, randomBytes } from 'node:crypto';

/** A token to put in an emailed link, and the hash to store instead of it. */
export function createEmailToken(): { token: string; hash: string } {
  const token = randomBytes(32).toString('base64url');
  return { token, hash: hashToken(token) };
}

/** SHA-256 is enough here: the token is random, so there is nothing to brute-force. */
export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}
