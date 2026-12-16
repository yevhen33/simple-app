import { readdir, stat } from 'node:fs/promises';
import path from 'node:path';
import { Post } from '../models/Post.ts';
import { logger } from './logger.ts';
import { removeUpload } from './uploads.ts';
import { User } from '../models/User.ts';

/** A form may be open for a while between uploading a photo and saving it. */
export const ORPHAN_MAX_AGE_MS = 24 * 60 * 60 * 1000;
const CLEANUP_INTERVAL_MS = 60 * 60 * 1000;

/** File systems may ignore case. */
function normalize(name: string): string {
  return name.toLowerCase();
}

async function referencedUploads(): Promise<Set<string>> {
  const [photos, images] = await Promise.all([User.distinct('photo'), Post.distinct('imageSrc')]);
  return new Set(
    [...photos, ...images].filter((v): v is string => typeof v === 'string').map(normalize)
  );
}

/**
 * Deletes uploads that no user or post references and that are older than `maxAgeMs`.
 * Returns the names of the removed files.
 */
export async function removeOrphanUploads(
  uploadsDir: string,
  { maxAgeMs = ORPHAN_MAX_AGE_MS, now = Date.now() }: { maxAgeMs?: number; now?: number } = {}
): Promise<string[]> {
  const entries = await readdir(uploadsDir, { withFileTypes: true });
  const candidates = entries.filter(e => e.isFile() && !e.name.startsWith('.'));
  if (candidates.length === 0) return [];

  const referenced = await referencedUploads();
  const removed: string[] = [];
  for (const { name } of candidates) {
    if (referenced.has(normalize(name))) continue;
    const filePath = path.join(uploadsDir, name);
    const { mtimeMs } = await stat(filePath);
    if (now - mtimeMs < maxAgeMs) continue;
    // Also drops the unfiltered copy kept for "restore original"
    await removeUpload(uploadsDir, name);
    removed.push(name);
  }
  return removed;
}

/** Runs the cleanup now and then every hour; returns a function that stops it. */
export function scheduleOrphanCleanup(uploadsDir: string): () => void {
  const run = (): void => {
    removeOrphanUploads(uploadsDir)
      .then(removed => {
        if (removed.length > 0) logger.info({ count: removed.length }, 'Removed unused uploads');
      })
      .catch((err: unknown) => logger.error({ err }, 'Upload cleanup failed'));
  };
  run();
  const timer = setInterval(run, CLEANUP_INTERVAL_MS);
  timer.unref();
  return () => clearInterval(timer);
}
