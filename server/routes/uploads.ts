import { Router } from 'express';
import { isImageFilterName } from '../imageFilters.ts';
import { applyFilterInWorker } from '../lib/applyFilter.ts';
import {
  createRateLimiter,
  createUserRateLimiter,
  currentUserId,
  requireAuth
} from '../lib/auth.ts';
import { HttpError } from '../lib/httpError.ts';
import { assertImageWithinLimits } from '../lib/imageLimits.ts';
import { withImageLock } from '../lib/imageLock.ts';
import { requireOwnImage, storedName } from '../lib/images.ts';
import { CASE_INSENSITIVE, fields } from '../lib/requests.ts';
import { keepOriginal, removeUpload, resolveUpload, restoreOriginal } from '../lib/uploads.ts';
import { Post } from '../models/Post.ts';
import { User } from '../models/User.ts';
import { formFields, type RouteContext } from './context.ts';

/** Image uploads and the filters applied to them. */
export function uploadRoutes({
  uploadsDir,
  upload,
  authRateLimit,
  userUploadRateLimit,
  writeLimiters
}: RouteContext): Router {
  const router = Router();
  const anonymousUploadLimiter = createRateLimiter(authRateLimit, { anonymousOnly: true });
  const userUploadLimiter = createUserRateLimiter(userUploadRateLimit);

  // Registration uploads the photo before the account exists, so this stays public
  router.post(
    '/uploads',
    anonymousUploadLimiter,
    userUploadLimiter,
    upload.single('image'),
    async (req, res) => {
      if (!req.file) throw new HttpError(400, 'No image uploaded');
      try {
        await assertImageWithinLimits(req.file.path, req.file.mimetype);
      } catch (error) {
        await removeUpload(uploadsDir, req.file.filename);
        throw error;
      }
      res.status(201).json({ name: req.file.filename });
    }
  );

  router.use('/uploads/:name', requireAuth);

  /** The path of an upload you own, from the route; 404 for names that can't be one. */
  async function ownUpload(req: Parameters<typeof requireOwnImage>[0]): Promise<string> {
    const filePath = resolveUpload(uploadsDir, req.params.name);
    if (!filePath) throw new HttpError(404, 'Image not found');
    await requireOwnImage(req, filePath);
    return filePath;
  }

  router.delete('/uploads/:name', async (req, res) => {
    const filePath = await ownUpload(req);
    const name = storedName(filePath);
    const userId = currentUserId(req);
    // A post must have an image: removing it would leave the post pointing at nothing
    if (await Post.exists({ user: userId, imageSrc: name }).collation(CASE_INSENSITIVE)) {
      throw new HttpError(409, 'This image belongs to a post: delete or edit the post instead');
    }
    await removeUpload(uploadsDir, name);
    await User.updateOne({ _id: userId, photo: name }, { photo: '' }).collation(CASE_INSENSITIVE);
    res.status(204).end();
  });

  // Filters stack on the current image; the unfiltered one is kept so it can be restored
  router.post(
    '/uploads/:name/filters',
    writeLimiters.filters,
    formFields(upload),
    async (req, res) => {
      const filter = fields(req).filter;
      if (!isImageFilterName(filter)) throw new HttpError(400, 'Unknown filter');
      const filePath = await ownUpload(req);
      await withImageLock(filePath, async () => {
        await assertImageWithinLimits(filePath);
        await keepOriginal(filePath);
        await applyFilterInWorker({ filePath, filter });
      });
      res.status(204).end();
    }
  );

  router.delete('/uploads/:name/filters', async (req, res) => {
    const filePath = await ownUpload(req);
    if (!(await withImageLock(filePath, () => restoreOriginal(filePath)))) {
      throw new HttpError(409, 'No filter has been applied to this image');
    }
    res.status(204).end();
  });

  return router;
}
