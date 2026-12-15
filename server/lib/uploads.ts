import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync } from 'node:fs';
import { unlink } from 'node:fs/promises';
import path from 'node:path';
import multer from 'multer';
import { HttpError } from './httpError.ts';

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
  // Older clients sent "uploads/<file>"; only the bare file name is meaningful
  const fileName = name.replace(/^uploads\//, '');
  if (!/^[^/\\\0]+$/.test(fileName) || fileName.startsWith('.')) return null;
  return path.join(uploadsDir, fileName);
}

/** Deletes an uploaded image; missing files and unsafe names are ignored. */
export async function removeUpload(uploadsDir: string, name: unknown): Promise<boolean> {
  const filePath = resolveUpload(uploadsDir, name);
  if (!filePath || !existsSync(filePath)) return false;
  await unlink(filePath);
  return true;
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
