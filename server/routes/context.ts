import type { RequestHandler } from 'express';
import type { Multer } from 'multer';
import type { RateLimitOptions, SessionEnded } from '../lib/auth.ts';
import type { IceConfig } from '../lib/iceServers.ts';
import type { Mailer } from '../lib/mail.ts';
import type { Moderation } from '../lib/moderation.ts';
import type { PushNotification } from '../lib/notifications.ts';
import type { WriteLimiters } from '../lib/writeLimits.ts';

/** What the route modules share; built once in createApp. */
export interface RouteContext {
  uploadsDir: string;
  upload: Multer;
  ice: IceConfig;
  authRateLimit: RateLimitOptions;
  userUploadRateLimit: RateLimitOptions;
  onSessionEnded?: (ended: SessionEnded) => void;
  mailer: Mailer;
  /** Base of links in emails, without a trailing slash. */
  publicUrl: string;
  moderation: Moderation;
  writeLimiters: WriteLimiters;
  /** Sends a new notification to the recipient's open tabs. */
  pushNotification?: PushNotification;
  /** Deletes a post with its comments and image; also used by account deletion. */
  deletePostCascade: (postId: string) => Promise<void>;
}

/** Text fields of a multipart form; JSON bodies are parsed by express.json(). */
export function formFields(upload: Multer): RequestHandler {
  return upload.none();
}
