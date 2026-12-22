import type { Request } from 'express';
import mongoose from 'mongoose';
import { currentUserId } from './auth.ts';
import { HttpError } from './httpError.ts';
import { remoteUser } from '../models/remoteUser.ts';

export type Fields = Record<string, unknown>;

export const USER_PREVIEW = { name: 1, photo: 1 } as const;
// Logins saved before they were lower-cased may contain capitals
export const CASE_INSENSITIVE = { locale: 'en', strength: 2 } as const;
export const FORBIDDEN = 'You can only change your own records';

export const DEFAULT_PAGE_SIZE = 20;
export const MAX_PAGE_SIZE = 50;
/** Replies sent along with one page of top-level comments. */
export const MAX_REPLIES_PER_PAGE = 500;

/** Populates a user reference; users deleted by older versions show up as "Remote User". */
export function populateUser(
  path: 'user' | 'author' | 'likes',
  select: Record<string, 1> = USER_PREVIEW
) {
  return { path, select, transform: (doc: unknown) => doc ?? remoteUser };
}

/** The request body, from JSON or from a multipart form. */
export function fields(req: Request): Fields {
  return (req.body ?? {}) as Fields;
}

export function requireString(body: Fields, key: string): string {
  const value = body[key];
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new HttpError(400, `"${key}" is required`);
  }
  return value;
}

export function optionalString(body: Fields, key: string): string | undefined {
  const value = body[key];
  return typeof value === 'string' ? value : undefined;
}

export function pickStrings<K extends string>(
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

function toPositiveInt(value: unknown, fallback: number): number {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
}

/** Page through a query (?page=&limit=): no limit means the default page, a larger one is capped. */
export function paginate(params: Fields): { skip: number; limit: number } {
  const limit = Math.min(toPositiveInt(params.limit, DEFAULT_PAGE_SIZE), MAX_PAGE_SIZE);
  const page = toPositiveInt(params.page, 1);
  return { limit, skip: (page - 1) * limit };
}

/** A route parameter that must be a MongoDB id; anything else is a 404, like a missing record. */
export function idParam(req: Request, name = 'id'): string {
  const value = req.params[name];
  if (typeof value !== 'string' || !mongoose.isObjectIdOrHexString(value)) {
    throw new HttpError(404, 'Not found');
  }
  return value;
}

/** Changing a profile is only allowed for the signed-in user themselves. */
export function requireSelf(req: Request, userId: string): void {
  if (userId !== currentUserId(req)) throw new HttpError(403, FORBIDDEN);
}

export function isDuplicateKeyError(err: unknown): boolean {
  return typeof err === 'object' && err !== null && 'code' in err && err.code === 11000;
}

/**
 * The 4xx status Express and body-parser put on errors about the request itself:
 * invalid JSON, a body that is too large, a malformed URL. Undefined for anything else.
 */
export function clientErrorStatus(err: unknown): number | undefined {
  if (!(err instanceof Error) || !('status' in err)) return undefined;
  const { status } = err;
  return typeof status === 'number' && status >= 400 && status < 500 ? status : undefined;
}
