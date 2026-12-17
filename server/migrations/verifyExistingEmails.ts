import type { Logger } from 'pino';
import { User } from '../models/User.ts';

/**
 * Email confirmation came in 2.3. Accounts made before it have no `emailVerified`
 * field and count as confirmed, so nobody who already used the app is locked out.
 * Safe to run on every start: newer accounts always have the field.
 */
export async function verifyExistingEmails(log: Logger): Promise<void> {
  const { modifiedCount } = await User.collection.updateMany(
    { emailVerified: { $exists: false } },
    { $set: { emailVerified: true } }
  );
  if (modifiedCount > 0) log.info({ modifiedCount }, 'Marked existing accounts as confirmed');
}
