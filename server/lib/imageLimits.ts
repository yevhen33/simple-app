import { readFile } from 'node:fs/promises';
import { imageSize } from 'image-size';
import { HttpError } from './httpError.ts';

/** Larger sides would need hundreds of MB once decoded, so they are refused before decoding. */
export const MAX_IMAGE_SIDE = 4000;

/** Formats we accept, by the type image-size reads from the file's own bytes. */
const ALLOWED_TYPES: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  webp: 'image/webp'
};

/**
 * Reads the type and dimensions from the file's header (no pixel decoding) and
 * rejects anything that is not really a PNG, JPEG or WebP, does not match the
 * declared type, or would be too large to decode.
 */
export async function assertImageWithinLimits(
  filePath: string,
  declaredType?: string
): Promise<void> {
  const buffer = await readFile(filePath).catch((error: unknown) => {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      throw new HttpError(404, 'Image not found');
    }
    throw error;
  });
  let width: number;
  let height: number;
  let type: string | undefined;
  try {
    ({ width, height, type } = imageSize(buffer));
  } catch {
    throw new HttpError(400, 'Unreadable image');
  }
  // The Content-Type comes from the client; the bytes are what a browser would sniff
  const actualType = type ? ALLOWED_TYPES[type] : undefined;
  if (!actualType) throw new HttpError(400, 'Only .jpg, .png and .webp images are allowed');
  if (declaredType && declaredType !== actualType) {
    throw new HttpError(400, 'The file content does not match its image type');
  }
  if (!width || !height || width > MAX_IMAGE_SIDE || height > MAX_IMAGE_SIDE) {
    throw new HttpError(400, `Image must be at most ${MAX_IMAGE_SIDE}×${MAX_IMAGE_SIDE} pixels`);
  }
}
