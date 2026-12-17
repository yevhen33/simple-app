import path from 'node:path';
import { randomUUID } from 'node:crypto';
import type { Server as HttpServer } from 'node:http';
import express, {
  type NextFunction,
  type Request,
  type RequestHandler,
  type Response
} from 'express';
import mongoose from 'mongoose';
import multer from 'multer';
import { pinoHttp } from 'pino-http';
import type { RateLimitOptions, SessionEnded } from './lib/auth.ts';
import { HttpError } from './lib/httpError.ts';
import type { IceConfig } from './lib/iceServers.ts';
import { createMailer, type Mailer } from './lib/mail.ts';
import { logger } from './lib/logger.ts';
import { mountPeerServer } from './lib/peerServer.ts';
import { isDuplicateKeyError } from './lib/requests.ts';
import { securityHeaders } from './lib/securityHeaders.ts';
import { createUploader, removeUpload } from './lib/uploads.ts';
import { Comment } from './models/Comment.ts';
import { Post } from './models/Post.ts';
import { chatRoutes } from './routes/chat.ts';
import { reportRoutes } from './routes/reports.ts';
import { notificationRoutes } from './routes/notifications.ts';
import { Notification } from './models/Notification.ts';
import type { PushNotification } from './lib/notifications.ts';
import { createModeration } from './lib/moderation.ts';
import { deleteReportsFor } from './models/Report.ts';
import { commentRoutes } from './routes/comments.ts';
import type { RouteContext } from './routes/context.ts';
import { emailConfirmationRoutes } from './routes/emailConfirmations.ts';
import { passwordResetRoutes } from './routes/passwordResets.ts';
import { postRoutes } from './routes/posts.ts';
import { sessionRoutes } from './routes/session.ts';
import { uploadRoutes } from './routes/uploads.ts';
import { userRoutes } from './routes/users.ts';

export { DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE } from './lib/requests.ts';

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
  /** Sends emails; by default they are written to the log. */
  mailer?: Mailer;
  /** Base of links in emails. */
  publicUrl?: string;
  /** Live delivery of notifications; set once the socket server exists. */
  pushNotification?: PushNotification;
  /** Logins of the moderators. */
  adminEmails?: readonly string[];
  /** Called after a logout or account deletion, so open chat sockets can be closed too. */
  onSessionEnded?: (ended: SessionEnded) => void;
}

const DEFAULT_AUTH_RATE_LIMIT: RateLimitOptions = { limit: 20, windowMs: 15 * 60 * 1000 };
const DEFAULT_USER_UPLOAD_RATE_LIMIT: RateLimitOptions = { limit: 30, windowMs: 60 * 60 * 1000 };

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
  onSessionEnded,
  mailer = createMailer({ from: 'Simple App <no-reply@localhost>' }),
  publicUrl = 'http://localhost:5000',
  adminEmails = [],
  pushNotification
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

  async function deletePostCascade(postId: string): Promise<void> {
    const post = await Post.findByIdAndDelete(postId);
    if (!post) return;
    const comments = await Comment.find({ post: post._id }, { _id: 1 });
    await deleteReportsFor([post._id.toString(), ...comments.map(comment => String(comment._id))]);
    await Notification.deleteMany({ post: post._id });
    await Comment.deleteMany({ post: post._id });
    await removeUpload(uploadsDir, post.imageSrc);
  }

  const context: RouteContext = {
    uploadsDir,
    upload: createUploader(uploadsDir),
    ice,
    authRateLimit,
    userUploadRateLimit,
    onSessionEnded,
    deletePostCascade,
    mailer,
    publicUrl,
    moderation: createModeration(adminEmails),
    pushNotification
  };

  const api = express.Router();
  api.use(sessionMiddleware);
  // JSON from the client; multipart forms are parsed per route (text fields or one image)
  api.use(express.json({ limit: '100kb' }));
  api.use(
    sessionRoutes(context),
    passwordResetRoutes(context),
    emailConfirmationRoutes(context),
    userRoutes(context),
    uploadRoutes(context),
    postRoutes(context),
    commentRoutes(context),
    chatRoutes(context),
    reportRoutes(context),
    notificationRoutes(context)
  );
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
