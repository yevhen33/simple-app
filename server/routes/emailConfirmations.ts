import { Router } from 'express';
import {
  createRateLimiter,
  createUserRateLimiter,
  currentUserId,
  requireAuth
} from '../lib/auth.ts';
import { sendConfirmation } from '../lib/emailConfirmation.ts';
import { HttpError } from '../lib/httpError.ts';
import { hashToken } from '../lib/tokens.ts';
import { User } from '../models/User.ts';
import type { RouteContext } from './context.ts';

const RESEND_LIMIT = { limit: 5, windowMs: 60 * 60 * 1000 };

/** Confirming the email address from the emailed link, and sending that link again. */
export function emailConfirmationRoutes(context: RouteContext): Router {
  const router = Router();
  const confirmLimiter = createRateLimiter(context.authRateLimit);

  // Signed-in users only: the link goes to the address of the current account
  router.post(
    '/email-confirmations',
    requireAuth,
    createUserRateLimiter(RESEND_LIMIT),
    async (req, res) => {
      const user = await User.findById(currentUserId(req), { login: 1, emailVerified: 1 });
      if (!user) throw new HttpError(401, 'Not signed in');
      if (user.emailVerified) throw new HttpError(409, 'Email already confirmed');
      if (!(await sendConfirmation(context, user))) {
        throw new HttpError(429, 'An email was sent a moment ago, try again in a few minutes');
      }
      res.status(202).json({ status: 'Confirmation email sent' });
    }
  );

  // No session needed: the link may be opened on another device
  router.post('/email-confirmations/:token', confirmLimiter, async (req, res) => {
    const user = await User.findOneAndUpdate(
      { emailTokenHash: hashToken(req.params.token), emailTokenExpires: { $gt: new Date() } },
      { emailVerified: true, $unset: { emailTokenHash: 1, emailTokenExpires: 1 } },
      { projection: { _id: 1 } }
    );
    if (!user) throw new HttpError(400, 'This link is invalid or has expired');
    res.status(204).end();
  });

  return router;
}
