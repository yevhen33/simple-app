import type { Request } from 'express';
import { User } from '../models/User.ts';
import { currentUserId } from './auth.ts';
import { HttpError } from './httpError.ts';

/** Moderators are listed by login in ADMIN_EMAILS; the list lives in config, not in the database. */
export interface Moderation {
  isModerator: (userId: string) => Promise<boolean>;
  /** Throws 403 unless the signed-in user is a moderator. */
  requireModerator: (req: Request) => Promise<void>;
}

export function parseAdminEmails(raw: string | undefined): string[] {
  return (raw ?? '')
    .split(',')
    .map(email => email.trim().toLowerCase())
    .filter(Boolean);
}

export function createModeration(adminEmails: readonly string[]): Moderation {
  const admins = new Set(adminEmails.map(email => email.toLowerCase()));

  async function isModerator(userId: string): Promise<boolean> {
    if (admins.size === 0) return false;
    const user = await User.findById(userId, { login: 1 });
    return Boolean(user && admins.has(user.login.toLowerCase()));
  }

  return {
    isModerator,
    requireModerator: async req => {
      if (!(await isModerator(currentUserId(req)))) {
        throw new HttpError(403, 'Moderators only');
      }
    }
  };
}
