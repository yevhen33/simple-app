import { Router } from 'express';
import {
  createRateLimiter,
  currentUserId,
  requireAuth,
  saveSession,
  signOut
} from '../lib/auth.ts';
import { sendConfirmation } from '../lib/emailConfirmation.ts';
import { HttpError } from '../lib/httpError.ts';
import { requireUsableUpload } from '../lib/images.ts';
import { checkPassword, hashPassword, requireValidNewPassword } from '../lib/password.ts';
import {
  CASE_INSENSITIVE,
  USER_PREVIEW,
  fields,
  idParam,
  optionalString,
  paginate,
  pickStrings,
  requireSelf,
  requireString
} from '../lib/requests.ts';
import { removeUpload } from '../lib/uploads.ts';
import { ChatMessage } from '../models/ChatMessage.ts';
import { Report, deleteReportsFor } from '../models/Report.ts';
import { Notification } from '../models/Notification.ts';
import { Comment } from '../models/Comment.ts';
import { Post } from '../models/Post.ts';
import { User } from '../models/User.ts';
import { formFields, type RouteContext } from './context.ts';

const EDITABLE_USER_FIELDS = ['name', 'photo', 'gender', 'date'] as const;

async function requireCurrentPassword(userId: string, currentPassword: string | undefined) {
  if (!currentPassword) throw new HttpError(403, 'Current password is required');
  const user = await User.findById(userId).select('+password');
  if (!user) throw new HttpError(404, 'User not found');
  const check = await checkPassword(currentPassword, user.password);
  if (!check.ok) throw new HttpError(403, 'Current password is wrong');
}

/** Sign-up, the users list, one profile, profile changes and account deletion. */
export function userRoutes(context: RouteContext): Router {
  const { uploadsDir, upload, authRateLimit, onSessionEnded, deletePostCascade } = context;
  const router = Router();
  const signUpLimiter = createRateLimiter(authRateLimit);

  router.post('/users', signUpLimiter, formFields(upload), async (req, res) => {
    const body = fields(req);
    const login = requireString(body, 'login').trim().toLowerCase();
    if (await User.exists({ login }).collation(CASE_INSENSITIVE))
      throw new HttpError(409, 'User already exists');
    const newPassword = requireString(body, 'password');
    requireValidNewPassword(newPassword);
    await requireUsableUpload(uploadsDir, optionalString(body, 'photo'), null, {
      allowEmpty: true
    });

    const user = await User.create({
      ...pickStrings(body, EDITABLE_USER_FIELDS),
      login,
      name: requireString(body, 'name'),
      password: await hashPassword(newPassword)
    });
    await sendConfirmation(context, user);
    const { password: _password, sessionVersion: _version, ...safeUser } = user.toObject();
    res.status(201).json(safeUser);
  });

  router.use('/users', requireAuth);

  // Other people's logins are their email addresses: only the public profile is shared.
  // Everyone but you, oldest account first, one page at a time
  router.get('/users', async (req, res) => {
    const { skip, limit } = paginate(req.query);
    const users = await User.find({ _id: { $ne: currentUserId(req) } }, USER_PREVIEW)
      .sort({ _id: 1 })
      .skip(skip)
      .limit(limit);
    res.json(users);
  });

  router.get('/users/:id', async (req, res) => {
    const id = idParam(req);
    const select = id === currentUserId(req) ? {} : USER_PREVIEW;
    const user = await User.findById(id, select);
    if (!user) throw new HttpError(404, 'User not found');
    res.json(user);
  });

  router.patch('/users/:id', formFields(upload), async (req, res) => {
    const id = idParam(req);
    requireSelf(req, id);
    const body = fields(req);
    const update: Record<string, string> = pickStrings(body, EDITABLE_USER_FIELDS);
    await requireUsableUpload(uploadsDir, update.photo, id, { allowEmpty: true });
    const password = optionalString(body, 'password') || undefined;
    if (password) {
      // A stolen session must not be enough to take the account over for good
      requireValidNewPassword(password);
      await requireCurrentPassword(id, optionalString(body, 'currentPassword'));
      update.password = await hashPassword(password);
    }

    const previous = await User.findByIdAndUpdate(
      id,
      password ? { ...update, $inc: { sessionVersion: 1 } } : update,
      { runValidators: true, projection: { photo: 1, sessionVersion: 1 } }
    );
    if (!previous) throw new HttpError(404, 'User not found');
    if (password) {
      // Keep this session; every other one is refused from now on
      req.session.sessionVersion = (previous.sessionVersion ?? 0) + 1;
      await saveSession(req);
      onSessionEnded?.({ userId: id, exceptSessionId: req.sessionID });
    }
    if (update.photo && previous.photo && update.photo !== previous.photo) {
      await removeUpload(uploadsDir, previous.photo);
    }
    res.json(await User.findById(previous._id));
  });

  router.delete('/users/:id', async (req, res) => {
    const id = idParam(req);
    requireSelf(req, id);
    const user = await User.findById(id);
    if (!user) throw new HttpError(404, 'User not found');

    // No transactions on a standalone MongoDB: every step is safe to repeat, and the
    // account goes last, so after a crash the same request finishes the job
    const posts = await Post.find({ user: user._id });
    for (const post of posts) await deletePostCascade(post._id.toString());

    const ownComments = await Comment.find({ author: user._id, parentId: { $in: [null, ''] } });
    const goneComments = await Comment.find(
      {
        $or: [{ author: user._id }, { parentId: { $in: ownComments.map(c => c._id.toString()) } }]
      },
      { _id: 1 }
    );
    await deleteReportsFor(goneComments.map(c => String(c._id)));
    await Report.deleteMany({ reporter: user._id });
    await Notification.deleteMany({ $or: [{ recipient: user._id }, { actor: user._id }] });
    await Comment.deleteMany({ parentId: { $in: ownComments.map(c => c._id.toString()) } });
    await Comment.deleteMany({ author: user._id });
    await ChatMessage.deleteMany({ author: user._id });
    await Post.updateMany({ likes: user._id }, { $pull: { likes: user._id } });
    await Comment.updateMany({ likes: user._id }, { $pull: { likes: user._id } });
    await removeUpload(uploadsDir, user.photo);
    await User.deleteOne({ _id: user._id });
    await signOut(req, res);
    // Every session of the deleted account, not only this one
    onSessionEnded?.({ userId: id });
    res.status(204).end();
  });

  return router;
}
