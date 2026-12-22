import type { RequestHandler } from 'express';
import { createUserRateLimiter } from './auth.ts';

const HOUR = 60 * 60 * 1000;

/**
 * Per signed-in user. Most of these reach other people (feed, notifications), and filters
 * keep a CPU core busy, so one account must not be able to flood them; a person using the
 * app stays far below.
 */
export const WRITE_LIMITS = {
  posts: { limit: 10, windowMs: HOUR },
  comments: { limit: 60, windowMs: HOUR },
  likes: { limit: 300, windowMs: HOUR },
  filters: { limit: 60, windowMs: HOUR }
} as const;

export type WriteLimiters = Record<keyof typeof WRITE_LIMITS, RequestHandler>;

/** One set per app, so post likes and comment likes share the same budget. */
export function createWriteLimiters(): WriteLimiters {
  return {
    posts: createUserRateLimiter(WRITE_LIMITS.posts),
    comments: createUserRateLimiter(WRITE_LIMITS.comments),
    likes: createUserRateLimiter(WRITE_LIMITS.likes),
    filters: createUserRateLimiter(WRITE_LIMITS.filters)
  };
}

/** Undoing a like is never limited: only the PUT that adds one is. */
export function onlyForPut(
  method: 'put' | 'delete',
  ...handlers: RequestHandler[]
): RequestHandler[] {
  return method === 'put' ? handlers : [];
}
