import { existsSync } from 'node:fs';
import path from 'node:path';
import express, {
  type NextFunction,
  type Request,
  type RequestHandler,
  type Response
} from 'express';
import { randomUUID } from 'node:crypto';
import type { Server as HttpServer } from 'node:http';
import mongoose from 'mongoose';
import multer from 'multer';
import { pinoHttp } from 'pino-http';
import { isImageFilterName } from './imageFilters.ts';
import { applyFilterInWorker } from './lib/applyFilter.ts';
import {
  createRateLimiter,
  createUserRateLimiter,
  saveSession,
  currentUserId,
  requireAuth,
  signIn,
  signOut,
  type RateLimitOptions,
  type SessionEnded
} from './lib/auth.ts';
import { HttpError } from './lib/httpError.ts';
import { assertImageWithinLimits } from './lib/imageLimits.ts';
import { iceServersFor, type IceConfig } from './lib/iceServers.ts';
import { logger } from './lib/logger.ts';
import { mountPeerServer } from './lib/peerServer.ts';
import { securityHeaders } from './lib/securityHeaders.ts';
import {
  checkLogin,
  checkPassword,
  hashPassword,
  requireValidNewPassword
} from './lib/password.ts';
import { createUploader, removeUpload, resolveUpload } from './lib/uploads.ts';
import { Comment } from './models/Comment.ts';
import { Post } from './models/Post.ts';
import { remoteUser } from './models/remoteUser.ts';
import { User } from './models/User.ts';

export interface AppOptions {
  uploadsDir: string;
  /** Built client to serve (production only; Vite serves it in development). */
  clientDir?: string;
  /** Created once by the caller, so socket.io can share the same sessions. */
  sessionMiddleware: RequestHandler;
  /** Express "trust proxy" setting, needed behind a reverse proxy for secure cookies and rate limits. */
  trustProxy?: boolean | number;
  /** Per-IP limit for login, registration and uploads by anonymous visitors (each counted apart). */
  authRateLimit?: RateLimitOptions;
  /** The HTTP server the app runs on; needed to mount the video signalling server. */
  httpServer?: HttpServer;
  /** STUN/TURN servers handed to the video-call client. */
  ice?: IceConfig;
  /** Send Strict-Transport-Security; only behind HTTPS in production. */
  hsts?: boolean;
  /** Per-user limit for uploads by signed-in users. */
  userUploadRateLimit?: RateLimitOptions;
  /** Called after a logout or account deletion, so open chat sockets can be closed too. */
  onSessionEnded?: (ended: SessionEnded) => void;
}

const DEFAULT_AUTH_RATE_LIMIT: RateLimitOptions = { limit: 20, windowMs: 15 * 60 * 1000 };
const DEFAULT_USER_UPLOAD_RATE_LIMIT: RateLimitOptions = { limit: 30, windowMs: 60 * 60 * 1000 };

type Fields = Record<string, unknown>;

const USER_PREVIEW = { name: 1, foto: 1 } as const;
/** Populates a user reference; users deleted by older versions show up as "Remote User". */
function populateUser(path: 'user' | 'author' | 'likes', select: Record<string, 1> = USER_PREVIEW) {
  return { path, select, transform: (doc: unknown) => doc ?? remoteUser };
}

// Logins saved before they were lower-cased may contain capitals
const CASE_INSENSITIVE = { locale: 'en', strength: 2 } as const;
const EDITABLE_USER_FIELDS = ['name', 'foto', 'gender', 'date'] as const;
const EDITABLE_POST_FIELDS = ['titlePost', 'descriptionPost', 'imageSrc'] as const;

function fields(req: Request): Fields {
  return (req.body ?? {}) as Fields;
}

function requireString(body: Fields, key: string): string {
  const value = body[key];
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new HttpError(400, `"${key}" is required`);
  }
  return value;
}

function optionalString(body: Fields, key: string): string | undefined {
  const value = body[key];
  return typeof value === 'string' && value !== 'undefined' ? value : undefined;
}

function toPositiveInt(value: unknown, fallback: number): number {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
}

function pickStrings<K extends string>(
  body: Fields,
  keys: readonly K[]
): Partial<Record<K, string>> {
  const result: Partial<Record<K, string>> = {};
  for (const key of keys) {
    const value = optionalString(body, key);
    if (value !== undefined) result[key] = value;
  }
  return result;
}

export const DEFAULT_PAGE_SIZE = 20;
export const MAX_PAGE_SIZE = 50;
/** Replies sent along with one page of top-level comments. */
export const MAX_REPLIES_PER_PAGE = 500;

/** Page through a query: a missing limit means the default page, a larger one is capped. */
function paginate(params: Fields): { skip: number; limit: number } {
  const limit = Math.min(toPositiveInt(params.limit, DEFAULT_PAGE_SIZE), MAX_PAGE_SIZE);
  const page = toPositiveInt(params.currentPage ?? params.page, 1);
  return { limit, skip: (page - 1) * limit };
}

function parseIdList(raw: unknown): string[] {
  if (typeof raw !== 'string') throw new HttpError(400, '"likes" must be a JSON array');
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new HttpError(400, '"likes" must be a JSON array');
  }
  if (!Array.isArray(parsed) || !parsed.every(id => typeof id === 'string')) {
    throw new HttpError(400, '"likes" must be a JSON array of ids');
  }
  return [...new Set(parsed)];
}

/**
 * Whether the acting user should like the post after this request: "liked" from
 * current clients, or, from clients loaded before 2.1, whether the whole list they
 * send contains the user.
 */
function wantsLike(body: Fields, user: string): boolean {
  if (body.liked === 'true') return true;
  if (body.liked === 'false') return false;
  if (body.likes !== undefined) return parseIdList(body.likes).includes(user);
  throw new HttpError(400, '"liked" must be "true" or "false"');
}

function isDuplicateKeyError(err: unknown): boolean {
  return typeof err === 'object' && err !== null && 'code' in err && err.code === 11000;
}

const FORBIDDEN = 'You can only change your own records';

/** Changing a profile is only allowed for the signed-in user themselves. */
function requireSelf(req: Request, userId: string): void {
  if (userId !== currentUserId(req)) throw new HttpError(403, FORBIDDEN);
}

async function findOwnPost(req: Request, postId: string) {
  const post = await Post.findById(postId);
  if (!post) throw new HttpError(404, 'Post not found');
  if (String(post.user) !== currentUserId(req)) throw new HttpError(403, FORBIDDEN);
  return post;
}

async function findOwnComment(req: Request, commentId: string) {
  const comment = await Comment.findById(commentId);
  if (!comment) throw new HttpError(404, 'Comment not found');
  if (String(comment.author) !== currentUserId(req)) throw new HttpError(403, FORBIDDEN);
  return comment;
}

/** The ways one upload can be written in a record; older records keep an "uploads/" prefix. */
function storedNames(filePath: string): string[] {
  const name = path.basename(filePath);
  // macOS/APFS treats Unicode variants of one name as the same file; generated names are ASCII
  if (!/^[\x21-\x7e]+$/.test(name)) throw new HttpError(400, 'Invalid image name');
  return [name, `uploads/${name}`];
}

/** An upload belongs to whoever uses it as their photo or as the image of their post. */
async function requireOwnImage(req: Request, filePath: string): Promise<void> {
  const stored = storedNames(filePath);
  const userId = currentUserId(req);
  // Case-insensitive like the file systems of macOS and Windows, where USER-A.png opens user-a.png
  const owned =
    (await User.exists({ _id: userId, foto: { $in: stored } }).collation(CASE_INSENSITIVE)) ??
    (await Post.exists({ user: userId, imageSrc: { $in: stored } }).collation(CASE_INSENSITIVE));
  if (!owned) throw new HttpError(403, FORBIDDEN);
}

/**
 * A comment must belong to an existing post; a reply must answer a top-level
 * comment of that same post (the client shows one level of replies).
 */
async function requireCommentTarget(postId: string, parentId: string | undefined): Promise<void> {
  if (!mongoose.isObjectIdOrHexString(postId)) throw new HttpError(400, 'Invalid post');
  if (!(await Post.exists({ _id: postId }))) throw new HttpError(404, 'Post not found');
  if (parentId === undefined) return;

  if (!mongoose.isObjectIdOrHexString(parentId)) throw new HttpError(400, 'Invalid parent comment');
  const parent = await Comment.findById(parentId, { post: 1, commentID: 1 });
  if (!parent) throw new HttpError(400, 'Parent comment not found');
  if (!parent.post.equals(postId)) {
    throw new HttpError(400, 'Parent comment belongs to another post');
  }
  if (parent.commentID) throw new HttpError(400, 'Replies can only answer top-level comments');
}

async function requireCurrentPassword(userId: string, currentPassword: string | undefined) {
  if (!currentPassword) throw new HttpError(403, 'Current password is required');
  const user = await User.findById(userId).select('+password');
  if (!user) throw new HttpError(404, 'User not found');
  const check = await checkPassword(currentPassword, user.password);
  if (!check.ok) throw new HttpError(403, 'Current password is wrong');
}

/** Generated upload names, optionally with the "uploads/" prefix older records carry. */
const UPLOAD_NAME = /^(uploads\/)?[A-Za-z0-9_-][A-Za-z0-9._-]*$/;

/**
 * A photo or post image must be a file in our uploads folder: browsers load the value
 * as an <img src>, so an external URL would leak every viewer's IP to a third party.
 * Also refuses an upload someone else already uses; otherwise referencing it would
 * make it "yours" and open it to filters and deletion.
 * Empty means "no image" and is allowed only when `allowEmpty` is set.
 */
async function requireUsableUpload(
  uploadsDir: string,
  value: string | undefined,
  userId: string | null,
  { allowEmpty }: { allowEmpty: boolean }
): Promise<void> {
  if (value === undefined) return;
  if (value === '') {
    if (allowEmpty) return;
    throw new HttpError(400, 'Image is required');
  }
  const filePath = UPLOAD_NAME.test(value) ? resolveUpload(uploadsDir, value) : null;
  if (!filePath || !existsSync(filePath)) {
    throw new HttpError(400, 'Image must be a file uploaded to this site');
  }
  const stored = { $in: storedNames(filePath) };
  const claimed =
    (await User.exists({ _id: { $ne: userId }, foto: stored }).collation(CASE_INSENSITIVE)) ??
    (await Post.exists({ user: { $ne: userId }, imageSrc: stored }).collation(CASE_INSENSITIVE));
  if (claimed) throw new HttpError(403, 'This image belongs to someone else');
}

export function createApp({
  uploadsDir,
  clientDir,
  sessionMiddleware,
  trustProxy,
  authRateLimit = DEFAULT_AUTH_RATE_LIMIT,
  userUploadRateLimit = DEFAULT_USER_UPLOAD_RATE_LIMIT,
  hsts = false,
  httpServer,
  ice = { stunUrls: [], turnUrls: [] },
  onSessionEnded
}: AppOptions): express.Express {
  const app = express();
  app.disable('x-powered-by');
  app.use(
    pinoHttp({
      logger,
      // Reuse a proxy's id so one request can be followed across services
      genReqId: (req, res) => {
        const incoming = req.headers['x-request-id'];
        const id =
          typeof incoming === 'string' && /^[\w-]{1,64}$/.test(incoming) ? incoming : randomUUID();
        res.setHeader('X-Request-Id', id);
        return id;
      },
      // Health probes every few seconds would drown everything else
      autoLogging: { ignore: req => req.url === '/health' }
    })
  );
  app.use(securityHeaders({ hsts }));

  // For a load balancer or orchestrator: the process is up and MongoDB is connected
  app.get('/health', (_req, res) => {
    const dbUp = mongoose.connection.readyState === mongoose.ConnectionStates.connected;
    res
      .status(dbUp ? 200 : 503)
      .json({ status: dbUp ? 'ok' : 'unavailable', db: dbUp ? 'up' : 'down' });
  });
  if (trustProxy !== undefined) app.set('trust proxy', trustProxy);
  const upload = createUploader(uploadsDir);
  const api = express.Router();
  const loginLimiter = createRateLimiter(authRateLimit);
  const signUpLimiter = createRateLimiter(authRateLimit);
  const anonymousUploadLimiter = createRateLimiter(authRateLimit, { anonymousOnly: true });
  const userUploadLimiter = createUserRateLimiter(userUploadRateLimit);

  api.use(sessionMiddleware);

  async function deletePostCascade(postId: string): Promise<void> {
    const post = await Post.findByIdAndDelete(postId);
    if (!post) return;
    await Comment.deleteMany({ post: post._id });
    await removeUpload(uploadsDir, post.imageSrc);
  }

  // ---------- public: sign-up, login, logout ----------
  api.post('/new-user', signUpLimiter, upload.none(), async (req, res) => {
    const body = fields(req);
    const login = requireString(body, 'login').trim().toLowerCase();
    if (await User.exists({ login }).collation(CASE_INSENSITIVE))
      throw new HttpError(409, 'User already exists');
    const newPassword = requireString(body, 'password');
    requireValidNewPassword(newPassword);
    await requireUsableUpload(uploadsDir, optionalString(body, 'foto'), null, {
      allowEmpty: true
    });

    const user = await User.create({
      ...pickStrings(body, EDITABLE_USER_FIELDS),
      login,
      name: requireString(body, 'name'),
      password: await hashPassword(newPassword)
    });
    const { password: _password, sessionVersion: _version, ...safeUser } = user.toObject();
    res.status(201).json(safeUser);
  });

  api.post('/get-user', loginLimiter, upload.none(), async (req, res) => {
    const body = fields(req);
    const login = requireString(body, 'login').trim().toLowerCase();
    const password = requireString(body, 'password');

    const user = await User.findOne({ login })
      .collation(CASE_INSENSITIVE)
      .select('+password +sessionVersion');
    const check = await checkLogin(password, user?.password);
    if (!user || !check.ok) {
      res.json(false);
      return;
    }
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
    await signIn(req, user._id.toString(), user.sessionVersion ?? 0);
    const { password: _password, sessionVersion: _version, ...safeUser } = user.toObject();
    res.json(safeUser);
  });

  // Registration uploads the photo before the account exists, so this stays public
  api.post(
    '/upload-img',
    anonymousUploadLimiter,
    userUploadLimiter,
    upload.single('foto'),
    async (req, res) => {
      if (!req.file) throw new HttpError(400, 'No image uploaded');
      try {
        await assertImageWithinLimits(req.file.path, req.file.mimetype);
      } catch (error) {
        await removeUpload(uploadsDir, req.file.filename);
        throw error;
      }
      res.json(req.file.filename);
    }
  );

  api.post('/logout', async (req, res) => {
    const sessionId = req.sessionID;
    await signOut(req, res);
    onSessionEnded?.({ sessionId });
    res.json('Signed out');
  });

  api.use(requireAuth);

  api.get('/ice-servers', (req, res) => {
    res.json(iceServersFor(ice, currentUserId(req)));
  });

  api.get('/me', async (req, res) => {
    const user = await User.findById(currentUserId(req));
    if (!user) throw new HttpError(401, 'Not signed in');
    res.json(user);
  });

  // ---------- images ----------
  api.delete('/delete-img', upload.none(), async (req, res) => {
    const img = fields(req).img;
    const filePath = resolveUpload(uploadsDir, img);
    if (!filePath) throw new HttpError(404, 'Image not found');
    await requireOwnImage(req, filePath);
    const stored = { $in: storedNames(filePath) };
    const userId = currentUserId(req);
    // A post must have an image: removing it would leave the post pointing at nothing
    if (await Post.exists({ user: userId, imageSrc: stored }).collation(CASE_INSENSITIVE)) {
      throw new HttpError(409, 'This image belongs to a post: delete or edit the post instead');
    }
    await removeUpload(uploadsDir, img);
    await User.updateOne({ _id: userId, foto: stored }, { foto: '' }).collation(CASE_INSENSITIVE);
    res.json('Image deleted');
  });

  api.post('/img-filter-add', upload.none(), async (req, res) => {
    const body = fields(req);
    if (!isImageFilterName(body.imgFilter)) throw new HttpError(400, 'Unknown filter');
    const filePath = resolveUpload(uploadsDir, body.imgSrc);
    if (!filePath) throw new HttpError(400, 'Invalid image');
    await requireOwnImage(req, filePath);

    await assertImageWithinLimits(filePath);
    await applyFilterInWorker({ filePath, filter: body.imgFilter });
    res.json('image processed');
  });

  // ---------- users ----------
  // Other people's logins are their email addresses: only the public profile is shared
  // Everyone but you, oldest account first, one page at a time (?page=&limit=)
  api.get('/get-users-list', async (req, res) => {
    const { skip, limit } = paginate(req.query);
    const users = await User.find({ _id: { $ne: currentUserId(req) } }, USER_PREVIEW)
      .sort({ _id: 1 })
      .skip(skip)
      .limit(limit);
    res.json(users);
  });

  api.post('/get-user-id', upload.none(), async (req, res) => {
    const id = requireString(fields(req), '_id');
    const select = id === currentUserId(req) ? {} : USER_PREVIEW;
    res.json((await User.findById(id, select)) ?? false);
  });

  api.delete('/delete-user', upload.none(), async (req, res) => {
    const id = requireString(fields(req), '_id');
    requireSelf(req, id);
    const user = await User.findById(id);
    if (!user) throw new HttpError(404, 'User not found');

    // No transactions on a standalone MongoDB: every step is safe to repeat, and the
    // account goes last, so after a crash the same request finishes the job
    const posts = await Post.find({ user: user._id });
    for (const post of posts) await deletePostCascade(post._id.toString());

    const ownComments = await Comment.find({ author: user._id, commentID: { $in: [null, ''] } });
    await Comment.deleteMany({ commentID: { $in: ownComments.map(c => c._id.toString()) } });
    await Comment.deleteMany({ author: user._id });
    await Post.updateMany({ likes: user._id }, { $pull: { likes: user._id } });
    await Comment.updateMany({ likes: user._id }, { $pull: { likes: user._id } });
    await removeUpload(uploadsDir, user.foto);
    await User.deleteOne({ _id: user._id });
    await signOut(req, res);
    // Every session of the deleted account, not only this one
    onSessionEnded?.({ userId: id });

    res.json('Delete');
  });

  api.post('/change-user', upload.none(), async (req, res) => {
    const body = fields(req);
    const id = requireString(body, '_id');
    requireSelf(req, id);
    const update: Record<string, string> = pickStrings(body, EDITABLE_USER_FIELDS);
    await requireUsableUpload(uploadsDir, update.foto, id, { allowEmpty: true });
    const password = optionalString(body, 'password');
    if (password) {
      // A stolen session must not be enough to take the account over for good
      requireValidNewPassword(password);
      await requireCurrentPassword(id, optionalString(body, 'currentPassword'));
      update.password = await hashPassword(password);
    }

    const previous = await User.findByIdAndUpdate(
      id,
      password ? { ...update, $inc: { sessionVersion: 1 } } : update,
      { runValidators: true, projection: { foto: 1, sessionVersion: 1 } }
    );
    if (!previous) throw new HttpError(404, 'User not found');
    if (password) {
      // Keep this session; every other one is refused from now on
      req.session.sessionVersion = (previous.sessionVersion ?? 0) + 1;
      await saveSession(req);
      onSessionEnded?.({ userId: id, exceptSessionId: req.sessionID });
    }
    if (update.foto && previous.foto && update.foto !== previous.foto) {
      await removeUpload(uploadsDir, previous.foto);
    }
    res.json(await User.findById(previous._id));
  });

  // ---------- posts ----------
  api.post('/new-post', upload.none(), async (req, res) => {
    const body = fields(req);
    await requireUsableUpload(uploadsDir, requireString(body, 'imageSrc'), currentUserId(req), {
      allowEmpty: false
    });
    const post = await Post.create({
      ...pickStrings(body, EDITABLE_POST_FIELDS),
      imageSrc: requireString(body, 'imageSrc'),
      user: currentUserId(req)
    });
    res.status(201).json(await post.populate(populateUser('user')));
  });

  // Newest first, one page at a time (?page=&limit=)
  api.get('/get-all-posts', async (req, res) => {
    const { skip, limit } = paginate(req.query);
    const posts = await Post.find({})
      .populate(populateUser('user', { name: 1 }))
      .sort({ created: -1, _id: -1 })
      .skip(skip)
      .limit(limit);
    res.json(posts);
  });

  api.post('/get-post', upload.none(), async (req, res) => {
    res.json(await Post.findById(requireString(fields(req), '_id')));
  });

  api.delete('/delete-post', upload.none(), async (req, res) => {
    const post = await findOwnPost(req, requireString(fields(req), '_id'));
    await deletePostCascade(post._id.toString());
    res.json('Delete Post');
  });

  api.post('/get-posts-id', upload.none(), async (req, res) => {
    const body = fields(req);
    const { skip, limit } = paginate(body);
    const posts = await Post.find({ user: requireString(body, '_id') })
      .populate(populateUser('user', { name: 1 }))
      .sort({ created: -1 })
      .skip(skip)
      .limit(limit);
    res.json(posts);
  });

  api.post('/get-date-posts', upload.none(), async (req, res) => {
    const body = fields(req);
    const { skip, limit } = paginate(body);
    const order = Number(body.filter) === 1 ? 1 : -1;
    const posts = await Post.find({})
      .populate(populateUser('user', { name: 1 }))
      .sort({ created: order })
      .skip(skip)
      .limit(limit);
    res.json(posts);
  });

  api.get('/get-count-posts', async (_req, res) => {
    res.json(await Post.countDocuments({}));
  });

  api.post('/get-count-my-posts', upload.none(), async (req, res) => {
    res.json(await Post.countDocuments({ user: requireString(fields(req), '_id') }));
  });

  api.post('/edit-post', upload.none(), async (req, res) => {
    const body = fields(req);
    const update = pickStrings(body, EDITABLE_POST_FIELDS);
    const own = await findOwnPost(req, requireString(body, '_id'));
    await requireUsableUpload(uploadsDir, update.imageSrc, currentUserId(req), {
      allowEmpty: false
    });
    const previous = await Post.findByIdAndUpdate(own._id, update, { runValidators: true });
    if (!previous) throw new HttpError(404, 'Post not found');
    // Compare files, not strings: "uploads/x.png" and "x.png" are the same upload
    const newFile = update.imageSrc ? resolveUpload(uploadsDir, update.imageSrc) : null;
    if (update.imageSrc && newFile !== resolveUpload(uploadsDir, previous.imageSrc)) {
      await removeUpload(uploadsDir, previous.imageSrc);
    }
    res.json(await Post.findById(previous._id));
  });

  api.post('/update-likes', upload.none(), async (req, res) => {
    const body = fields(req);
    const user = currentUserId(req);
    const update = wantsLike(body, user)
      ? { $addToSet: { likes: user } }
      : { $pull: { likes: user } };
    const post = await Post.findByIdAndUpdate(requireString(body, '_id'), update, {
      returnDocument: 'after'
    });
    if (!post) throw new HttpError(404, 'Post not found');
    res.json(post);
  });

  api.post('/get-post-likes', upload.none(), async (req, res) => {
    const post = await Post.findById(requireString(fields(req), '_id')).populate(
      populateUser('likes')
    );
    res.json(post);
  });

  // ---------- comments ----------
  api.post('/get-comment-title', upload.none(), async (req, res) => {
    res.json(await Post.findById(requireString(fields(req), '_id')).populate(populateUser('user')));
  });

  api.post('/new-comment', upload.none(), async (req, res) => {
    const body = fields(req);
    const postId = requireString(body, 'post');
    const parentId = optionalString(body, 'commentID') || undefined;
    await requireCommentTarget(postId, parentId);
    const comment = await Comment.create({
      content: requireString(body, 'content'),
      author: currentUserId(req),
      post: postId,
      commentID: parentId
    });
    await comment.populate([populateUser('author'), { path: 'post' }]);
    res.status(201).json(comment);
  });

  // One page of top-level comments, oldest first, together with their replies
  api.post('/get-comments-post', upload.none(), async (req, res) => {
    const body = fields(req);
    const post = requireString(body, '_id');
    const { skip, limit } = paginate(body);
    const topLevel = await Comment.find({ post, commentID: { $in: [null, ''] } })
      .populate(populateUser('author'))
      .sort({ created: 1, _id: 1 })
      .skip(skip)
      .limit(limit);
    const replies = await Comment.find({
      post,
      commentID: { $in: topLevel.map(comment => comment._id.toString()) }
    })
      .populate(populateUser('author'))
      .sort({ created: 1, _id: 1 })
      .limit(MAX_REPLIES_PER_PAGE);
    res.json([...topLevel, ...replies]);
  });

  api.post('/get-count-comments', upload.none(), async (req, res) => {
    res.json(await Comment.countDocuments({ post: requireString(fields(req), '_id') }));
  });

  api.delete('/delete-comment', upload.none(), async (req, res) => {
    const comment = await findOwnComment(req, requireString(fields(req), '_id'));
    await comment.deleteOne();
    await Comment.deleteMany({ commentID: comment._id.toString() });
    res.json('Delete Comment');
  });

  api.post('/get-comment', upload.none(), async (req, res) => {
    res.json(await Comment.findById(requireString(fields(req), '_id')));
  });

  api.post('/edit-comment', upload.none(), async (req, res) => {
    const body = fields(req);
    const own = await findOwnComment(req, requireString(body, '_id'));
    const comment = await Comment.findByIdAndUpdate(
      own._id,
      { content: requireString(body, 'content') },
      { returnDocument: 'after', runValidators: true }
    );
    if (!comment) throw new HttpError(404, 'Comment not found');
    res.json(comment);
  });

  api.post('/update-comment-likes', upload.none(), async (req, res) => {
    const body = fields(req);
    const user = currentUserId(req);
    // flag is "true" when the user already liked the comment and is taking it back
    const update =
      body.flag === 'true' ? { $pull: { likes: user } } : { $addToSet: { likes: user } };
    const comment = await Comment.findByIdAndUpdate(requireString(body, '_id'), update, {
      returnDocument: 'after'
    });
    if (!comment) throw new HttpError(404, 'Comment not found');
    res.json(comment.likes);
  });

  api.post('/get-comment-likes', upload.none(), async (req, res) => {
    const comment = await Comment.findById(requireString(fields(req), '_id')).populate(
      populateUser('likes')
    );
    res.json(comment);
  });

  app.use('/api', api);
  app.use('/api', (_req, _res, next) => next(new HttpError(404, 'Not found')));

  app.use(express.static(uploadsDir));
  if (httpServer) mountPeerServer(app, httpServer, sessionMiddleware);

  if (clientDir) {
    app.use(express.static(clientDir));
    app.get('/{*splat}', (_req, res) => res.sendFile(path.join(clientDir, 'index.html')));
  }

  app.use((err: unknown, req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof HttpError) {
      res.status(err.status).json({ error: err.message });
    } else if (err instanceof multer.MulterError) {
      res.status(400).json({ error: err.message });
    } else if (err instanceof mongoose.Error.CastError) {
      res.status(400).json({ error: `Invalid ${err.path}` });
    } else if (isDuplicateKeyError(err)) {
      res.status(409).json({ error: 'Already exists' });
    } else if (err instanceof mongoose.Error.ValidationError) {
      res.status(400).json({ error: err.message });
    } else {
      logger.error({ err, reqId: req.id }, 'Unhandled error');
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  return app;
}
