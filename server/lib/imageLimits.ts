import { readFile } from 'node:fs/promises';
import { imageSize } from 'image-size';
import { HttpError } from './httpError.ts';

/** Larger sides would need hundreds of MB once decoded, so they are refused before decoding. */
export const MAX_IMAGE_SIDE = 4000;

/**
 * Reads the dimensions from the image header (no pixel decoding) and rejects
 * images that are not a supported format or would be too large to decode.
 */
export async function assertImageWithinLimits(filePath: string): Promise<void> {
  const buffer = await readFile(filePath).catch((error: unknown) => {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      throw new HttpError(404, 'Image not found');
    }
    throw error;
  });
  let width: number;
  let height: number;
  try {
    ({ width, height } = imageSize(buffer));
  } catch {
    throw new HttpError(400, 'Unreadable image');
  }
  if (!width || !height || width > MAX_IMAGE_SIDE || height > MAX_IMAGE_SIDE) {
    throw new HttpError(400, `Image must be at most ${MAX_IMAGE_SIDE}×${MAX_IMAGE_SIDE} pixels`);
  }
}
