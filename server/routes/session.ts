import { Router } from 'express';
import { createRateLimiter, currentUserId, requireAuth, signIn, signOut } from '../lib/auth.ts';
import { HttpError } from '../lib/httpError.ts';
import { iceServersFor } from '../lib/iceServers.ts';
import { checkLogin, hashPassword } from '../lib/password.ts';
import { CASE_INSENSITIVE, fields, requireString } from '../lib/requests.ts';
import { User } from '../models/User.ts';
import { formFields, type RouteContext } from './context.ts';

/** Sign in (POST /session), sign out (DELETE /session), who am I (GET /me). */
export function sessionRoutes({
  upload,
  ice,
  authRateLimit,
  onSessionEnded,
  moderation
}: RouteContext): Router {
  const router = Router();
  const loginLimiter = createRateLimiter(authRateLimit);

  router.post('/session', loginLimiter, formFields(upload), async (req, res) => {
    const body = fields(req);
    const login = requireString(body, 'login').trim().toLowerCase();
    const password = requireString(body, 'password');

    const user = await User.findOne({ login })
      .collation(CASE_INSENSITIVE)
      .select('+password +sessionVersion');
    const check = await checkLogin(password, user?.password);
    if (!user || !check.ok) throw new HttpError(401, 'Wrong login or password');
    if (check.needsRehash) {
      // updateOne, not save(): older accounts may hold values today's schema would refuse
      await User.updateOne({ _id: user._id }, { password: await hashPassword(password) });
    }
    if (req.session.cookie.secure && !req.secure) {
      // The browser would never get the cookie and the login would loop silently
      throw new Error(
        'Secure session cookie on a non-HTTPS request: set TRUST_PROXY or SECURE_COOKIE'
      );
    }
    // Signing in over an existing session replaces it: its live connections must go with it,
    // or they would keep receiving the previous user's notifications
    const replaced = req.session.userId ? req.sessionID : undefined;
    await signIn(req, user._id.toString(), user.sessionVersion ?? 0);
    if (replaced) onSessionEnded?.({ sessionId: replaced });
    const { password: _password, sessionVersion: _version, ...safeUser } = user.toObject();
    // Same shape as /api/me, so the client knows straight away what this user may do
    res.json({ ...safeUser, isModerator: await moderation.isModerator(user._id.toString()) });
  });

  router.delete('/session', async (req, res) => {
    const sessionId = req.sessionID;
    await signOut(req, res);
    onSessionEnded?.({ sessionId });
    res.status(204).end();
  });

  router.get('/me', requireAuth, async (req, res) => {
    const user = await User.findById(currentUserId(req));
    if (!user) throw new HttpError(401, 'Not signed in');
    res.json({ ...user.toJSON(), isModerator: await moderation.isModerator(user._id.toString()) });
  });

  router.get('/ice-servers', requireAuth, (req, res) => {
    res.json(iceServersFor(ice, currentUserId(req)));
  });

  return router;
}
