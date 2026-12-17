import type { NextFunction, Request, Response } from 'express';
import { currentUserId } from './auth.ts';
import { HttpError } from './httpError.ts';
import { logger } from './logger.ts';
import type { Mailer } from './mail.ts';
import { emailBudget } from './emailBudget.ts';
import { createEmailToken } from './tokens.ts';
import { User } from '../models/User.ts';

export const EMAIL_TOKEN_TTL_MS = 24 * 60 * 60 * 1000;
export const EMAIL_NOT_CONFIRMED = 'Email not confirmed';

/**
 * Stores a new confirmation token (replacing an older link) and emails it, unless the
 * address had an email very recently (see emailBudget); returns whether it was sent.
 * The email is not awaited: a slow or failing mail server must not fail the sign-up.
 */
export async function sendConfirmation(
  { mailer, publicUrl }: { mailer: Mailer; publicUrl: string },
  user: { _id: unknown; login: string }
): Promise<boolean> {
  const { token, hash } = createEmailToken();
  const budget = emailBudget('confirm');
  const { modifiedCount } = await User.updateOne(
    { _id: user._id, ...budget.filter },
    {
      emailTokenHash: hash,
      emailTokenExpires: new Date(Date.now() + EMAIL_TOKEN_TTL_MS),
      ...budget.record
    }
  );
  if (modifiedCount === 0) return false;
  mailer
    .send({
      to: user.login,
      subject: 'Confirm your email',
      text: [
        'Welcome! Open this link within 24 hours to confirm your email address:',
        `${publicUrl}/#confirm:${token}`,
        'If you did not sign up, ignore this email.'
      ].join('\n\n')
    })
    .catch((err: unknown) => logger.error({ err }, 'Sending the confirmation email failed'));
  return true;
}

/** Writing (posts, comments) needs a confirmed address; reading does not. */
export async function requireConfirmedEmail(
  req: Request,
  _res: Response,
  next: NextFunction
): Promise<void> {
  const user = await User.findById(currentUserId(req), { emailVerified: 1 });
  if (!user?.emailVerified) throw new HttpError(403, EMAIL_NOT_CONFIRMED);
  next();
}
