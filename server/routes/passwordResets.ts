import { Router } from 'express';
import { createRateLimiter } from '../lib/auth.ts';
import { HttpError } from '../lib/httpError.ts';
import { logger } from '../lib/logger.ts';
import { hashPassword, requireValidNewPassword } from '../lib/password.ts';
import { CASE_INSENSITIVE, fields, requireString } from '../lib/requests.ts';
import { emailBudget } from '../lib/emailBudget.ts';
import { createEmailToken, hashToken } from '../lib/tokens.ts';
import { User } from '../models/User.ts';
import { formFields, type RouteContext } from './context.ts';

export const RESET_TOKEN_TTL_MS = 60 * 60 * 1000;

/** "Forgot password": an emailed one-time link sets a new password. */
export function passwordResetRoutes({
  upload,
  authRateLimit,
  mailer,
  publicUrl,
  onSessionEnded
}: RouteContext): Router {
  const router = Router();
  const limiter = createRateLimiter(authRateLimit);

  // Same answer whether or not the account exists, so this can't be used to find accounts
  router.post('/password-resets', limiter, formFields(upload), async (req, res) => {
    const login = requireString(fields(req), 'login').trim().toLowerCase();
    const { token, hash } = createEmailToken();
    const budget = emailBudget('reset');
    // A new request replaces an older link, unless this address just got an email: then
    // nothing changes, and the answer is the same so it tells nothing about the account
    const user = await User.findOneAndUpdate(
      { login, ...budget.filter },
      {
        resetTokenHash: hash,
        resetTokenExpires: new Date(Date.now() + RESET_TOKEN_TTL_MS),
        ...budget.record
      },
      { projection: { login: 1 } }
    ).collation(CASE_INSENSITIVE);

    if (user) {
      // Not awaited: a slow mail server would otherwise tell who has an account
      mailer
        .send({
          to: user.login,
          subject: 'Reset your password',
          text: [
            'Someone asked to reset the password of your account.',
            `Open this link within an hour to choose a new one: ${publicUrl}/#reset:${token}`,
            'If it was not you, ignore this email: your password stays the same.'
          ].join('\n\n')
        })
        .catch((err: unknown) => logger.error({ err }, 'Sending the password reset email failed'));
    }
    res.status(202).json({ status: 'If the account exists, an email is on its way' });
  });

  router.post('/password-resets/:token', limiter, formFields(upload), async (req, res) => {
    const password = requireString(fields(req), 'password');
    requireValidNewPassword(password);
    const token = req.params.token;
    // Used once: the token is removed in the same update that checks it
    const user = await User.findOneAndUpdate(
      { resetTokenHash: hashToken(token), resetTokenExpires: { $gt: new Date() } },
      {
        password: await hashPassword(password),
        // The emailed link proves the address belongs to this person
        emailVerified: true,
        $inc: { sessionVersion: 1 },
        $unset: {
          resetTokenHash: 1,
          resetTokenExpires: 1,
          emailTokenHash: 1,
          emailTokenExpires: 1
        }
      },
      { projection: { _id: 1 } }
    );
    if (!user) throw new HttpError(400, 'This link is invalid or has expired');
    // Whoever had the account open (maybe the reason for the reset) is signed out
    onSessionEnded?.({ userId: String(user._id) });
    res.status(204).end();
  });

  return router;
}
