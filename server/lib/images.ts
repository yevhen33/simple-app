import { existsSync } from 'node:fs';
import path from 'node:path';
import type { Request } from 'express';
import { currentUserId } from './auth.ts';
import { HttpError } from './httpError.ts';
import { CASE_INSENSITIVE, FORBIDDEN } from './requests.ts';
import { removeUpload, resolveUpload } from './uploads.ts';
import { Post } from '../models/Post.ts';
import { User } from '../models/User.ts';

/** Generated upload names. */
const UPLOAD_NAME = /^[A-Za-z0-9_-][A-Za-z0-9._-]*$/;

/** The stored name of an upload path; refuses names a generated upload can't have. */
export function storedName(filePath: string): string {
  const name = path.basename(filePath);
  // macOS/APFS treats Unicode variants of one name as the same file; generated names are ASCII
  if (!/^[\x21-\x7e]+$/.test(name)) throw new HttpError(400, 'Invalid image name');
  return name;
}

/** An upload belongs to whoever uses it as their photo or as the image of their post. */
export async function requireOwnImage(req: Request, filePath: string): Promise<void> {
  const name = storedName(filePath);
  const userId = currentUserId(req);
  // Case-insensitive like the file systems of macOS and Windows, where USER-A.png opens user-a.png
  const owned =
    (await User.exists({ _id: userId, photo: name }).collation(CASE_INSENSITIVE)) ??
    (await Post.exists({ user: userId, imageSrc: name }).collation(CASE_INSENSITIVE));
  if (!owned) throw new HttpError(403, FORBIDDEN);
}

/**
 * Deletes an image that a post or profile stopped using, unless something else still
 * shows it: one upload may be the image of several posts and the profile photo.
 */
export async function removeUnusedUpload(uploadsDir: string, name: string): Promise<void> {
  const inUse =
    (await User.exists({ photo: name }).collation(CASE_INSENSITIVE)) ??
    (await Post.exists({ imageSrc: name }).collation(CASE_INSENSITIVE));
  if (!inUse) await removeUpload(uploadsDir, name);
}

/**
 * A photo or post image must be a file in our uploads folder: browsers load the value
 * as an <img src>, so an external URL would leak every viewer's IP to a third party.
 * Also refuses an upload someone else already uses; otherwise referencing it would
 * make it "yours" and open it to filters and deletion.
 * Empty means "no image" and is allowed only when `allowEmpty` is set.
 */
export async function requireUsableUpload(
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
  const name = storedName(filePath);
  const claimed =
    (await User.exists({ _id: { $ne: userId }, photo: name }).collation(CASE_INSENSITIVE)) ??
    (await Post.exists({ user: { $ne: userId }, imageSrc: name }).collation(CASE_INSENSITIVE));
  if (claimed) throw new HttpError(403, 'This image belongs to someone else');
}
