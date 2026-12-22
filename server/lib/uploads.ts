import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync } from 'node:fs';
import { copyFile, rename, rm, unlink } from 'node:fs/promises';
import path from 'node:path';
import multer from 'multer';
import { HttpError } from './httpError.ts';
import { withImageLock } from './imageLock.ts';

export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;

const EXTENSIONS: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp'
};

/**
 * Resolves a stored image name to a path inside the uploads folder.
 * Returns null for anything that could point outside it (e.g. "../server/app.ts").
 */
export function resolveUpload(uploadsDir: string, name: unknown): string | null {
  if (typeof name !== 'string') return null;
  if (!/^[^/\\\0]+$/.test(name) || name.startsWith('.')) return null;
  return path.join(uploadsDir, name);
}

/**
 * Where the unfiltered copy of an upload is kept once a filter is applied.
 * A dot folder: express.static does not serve it and the orphan cleanup skips it.
 */
export function originalsDir(uploadsDir: string): string {
  return path.join(uploadsDir, '.originals');
}

function originalOf(filePath: string): string {
  return path.join(originalsDir(path.dirname(filePath)), path.basename(filePath));
}

/** Keeps the unfiltered image before the first filter; later filters stack on the current one. */
export async function keepOriginal(filePath: string): Promise<void> {
  const original = originalOf(filePath);
  if (existsSync(original)) return;
  mkdirSync(path.dirname(original), { recursive: true });
  // In two steps: a crash while copying must not leave half a file as "the original"
  const partial = `${original}.partial`;
  await copyFile(filePath, partial);
  await rename(partial, original);
}

/** Puts the unfiltered image back; false when no filter was ever applied. */
export async function restoreOriginal(filePath: string): Promise<boolean> {
  const original = originalOf(filePath);
  if (!existsSync(original)) return false;
  await rename(original, filePath);
  return true;
}

/** Deletes an uploaded image and its kept original; missing files and unsafe names are ignored. */
export async function removeUpload(uploadsDir: string, name: unknown): Promise<boolean> {
  const filePath = resolveUpload(uploadsDir, name);
  if (!filePath) return false;
  // Waits for a running filter, which would otherwise bring the file back
  return withImageLock(filePath, async () => {
    await rm(originalOf(filePath), { force: true });
    if (!existsSync(filePath)) return false;
    await unlink(filePath);
    return true;
  });
}

export function createUploader(uploadsDir: string): multer.Multer {
  mkdirSync(uploadsDir, { recursive: true });

  const storage = multer.diskStorage({
    destination: uploadsDir,
    filename: (_req, file, cb) => {
      const ext = EXTENSIONS[file.mimetype] ?? '';
      cb(null, `user-${Date.now()}-${randomBytes(6).toString('hex')}${ext}`);
    }
  });

  return multer({
    storage,
    limits: { fileSize: MAX_UPLOAD_BYTES, files: 1 },
    fileFilter: (_req, file, cb) => {
      if (file.mimetype in EXTENSIONS) cb(null, true);
      else cb(new HttpError(400, 'Only .jpg, .png and .webp images are allowed'));
    }
  });
}
