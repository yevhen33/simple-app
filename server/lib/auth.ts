import { MongoStore } from 'connect-mongo';
import type { NextFunction, Request, RequestHandler, Response } from 'express';
import { rateLimit } from 'express-rate-limit';
import session from 'express-session';
import mongoose from 'mongoose';
import { User } from '../models/User.ts';
import { HttpError } from './httpError.ts';
import { logger } from './logger.ts';

declare module 'express-session' {
  interface SessionData {
    userId: string;
    /** The user's sessionVersion when this session signed in; missing in older sessions. */
    sessionVersion: number;
  }
}

export const SESSION_COOKIE = 'sid';

/** Which live connections (chat sockets) must close when sessions end outside a socket. */
export type SessionEnded =
  | { sessionId: string }
  /** Every session of the user, except `exceptSessionId` when given. */
  | { userId: string; exceptSessionId?: string };
const SESSION_TTL_SECONDS = 14 * 24 * 60 * 60;

export interface SessionOptions {
  secret: string;
  /** Send the cookie over HTTPS only; on in production. */
  secureCookie: boolean;
}

export interface RateLimitOptions {
  limit: number;
  windowMs: number;
}

/** Sessions live in MongoDB, so logging out or deleting a user revokes them at once. */
export function createSessionMiddleware({ secret, secureCookie }: SessionOptions): RequestHandler {
  const store = MongoStore.create({
    client: mongoose.connection.getClient(),
    ttl: SESSION_TTL_SECONDS
  });
  // The store builds its TTL index in the background and nobody awaits it: an unhandled
  // rejection there (database gone, no permission) would take the whole process down
  store.collectionP.catch((err: unknown) => {
    logger.error({ err }, 'Session store setup failed');
  });
  return session({
    name: SESSION_COOKIE,
    secret,
    resave: false,
    saveUninitialized: false,
    store,
    cookie: {
      httpOnly: true,
      sameSite: 'lax',
      secure: secureCookie,
      maxAge: SESSION_TTL_SECONDS * 1000
    }
  });
}

export function createRateLimiter(
  { limit, windowMs }: RateLimitOptions,
  { anonymousOnly = false }: { anonymousOnly?: boolean } = {}
): RequestHandler {
  return rateLimit({
    limit,
    windowMs,
    skip: req => anonymousOnly && Boolean(req.session.userId),
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: (_req, _res, next) => next(new HttpError(429, 'Too many attempts, try again later'))
  });
}

interface UserRateLimiterOptions {
  /** Requests this returns false for are not limited. */
  appliesTo?: (req: Request) => boolean;
  /** Count only answers with this status, e.g. failed attempts. */
  countStatus?: number;
}

/** Per signed-in user (not per IP); anonymous requests pass through untouched. */
export function createUserRateLimiter(
  { limit, windowMs }: RateLimitOptions,
  { appliesTo = () => true, countStatus }: UserRateLimiterOptions = {}
): RequestHandler {
  return rateLimit({
    limit,
    windowMs,
    skip: req => !req.session.userId || !appliesTo(req),
    // Counted up front and given back afterwards, so parallel attempts can't slip through
    skipSuccessfulRequests: countStatus !== undefined,
    requestWasSuccessful: (_req, res) => res.statusCode !== countStatus,
    keyGenerator: req => `user:${req.session.userId}`,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: (_req, _res, next) => next(new HttpError(429, 'Too many requests, try again later'))
  });
}

/**
 * Matches a user whose sessionVersion equals the session's; users and sessions
 * created before sessionVersion existed have none, which counts as 0.
 */
export function sessionVersionFilter(version: number | undefined): number | { $in: [0, null] } {
  return version ? version : { $in: [0, null] };
}

/** True while the session's user exists and has not changed their password since it signed in. */
export async function isSessionCurrent(
  userId: string,
  version: number | undefined
): Promise<boolean> {
  const user = await User.exists({ _id: userId, sessionVersion: sessionVersionFilter(version) });
  return user !== null;
}

/** Starts a fresh session for the user; a new id prevents session fixation. */
export async function signIn(req: Request, userId: string, sessionVersion = 0): Promise<void> {
  await new Promise<void>((resolve, reject) =>
    req.session.regenerate(err => (err ? reject(err) : resolve()))
  );
  req.session.userId = userId;
  req.session.sessionVersion = sessionVersion;
  await saveSession(req);
}

export async function saveSession(req: Request): Promise<void> {
  await new Promise<void>((resolve, reject) =>
    req.session.save(err => (err ? reject(err) : resolve()))
  );
}

export async function signOut(req: Request, res: Response): Promise<void> {
  await new Promise<void>((resolve, reject) =>
    req.session.destroy(err => (err ? reject(err) : resolve()))
  );
  res.clearCookie(SESSION_COOKIE);
}

/** The signed-in user's id; only valid on routes behind `requireAuth`. */
export function currentUserId(req: Request): string {
  const userId = req.session.userId;
  if (!userId) throw new HttpError(401, 'Not signed in');
  return userId;
}

export async function requireAuth(req: Request, res: Response, next: NextFunction): Promise<void> {
  const userId = req.session.userId;
  if (!userId) throw new HttpError(401, 'Not signed in');
  if (!(await isSessionCurrent(userId, req.session.sessionVersion))) {
    // The account was deleted, or its password changed, while this session was still alive
    await signOut(req, res);
    throw new HttpError(401, 'Not signed in');
  }
  next();
}
