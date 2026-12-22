import { Router } from 'express';
import type { Types } from 'mongoose';
import { logger } from '../lib/logger.ts';
import { notify } from '../lib/notifications.ts';
import { onlyForPut } from '../lib/writeLimits.ts';
import { currentUserId, requireAuth } from '../lib/auth.ts';
import { requireConfirmedEmail } from '../lib/emailConfirmation.ts';
import { HttpError } from '../lib/httpError.ts';
import { removeUnusedUpload, requireUsableUpload } from '../lib/images.ts';
import {
  FORBIDDEN,
  fields,
  idParam,
  paginate,
  pickStrings,
  populateUser,
  requireString,
  type Fields
} from '../lib/requests.ts';
import { Comment } from '../models/Comment.ts';
import { Post } from '../models/Post.ts';
import { formFields, type RouteContext } from './context.ts';

const EDITABLE_POST_FIELDS = ['title', 'description', 'imageSrc'] as const;

/** ?author=<id> narrows a list or count to one user's posts. */
function authorFilter(query: Fields): { user?: string } {
  const author = query.author;
  if (author === undefined) return {};
  if (typeof author !== 'string') throw new HttpError(400, 'Invalid author');
  return { user: author };
}

/** Comments and replies per post, in one query for a whole page; posts without any are left out. */
async function countComments(posts: Types.ObjectId[]): Promise<Map<string, number>> {
  const counts = await Comment.aggregate<{ _id: Types.ObjectId; count: number }>([
    { $match: { post: { $in: posts } } },
    { $group: { _id: '$post', count: { $sum: 1 } } }
  ]);
  return new Map(counts.map(({ _id, count }) => [String(_id), count]));
}

/** Posts, their likes, and counts. */
export function postRoutes({
  uploadsDir,
  upload,
  deletePostCascade,
  moderation,
  pushNotification,
  writeLimiters
}: RouteContext): Router {
  const router = Router();
  router.use('/posts', requireAuth);

  async function findOwnPost(req: Parameters<typeof currentUserId>[0]) {
    const post = await Post.findById(idParam(req));
    if (!post) throw new HttpError(404, 'Post not found');
    if (String(post.user) !== currentUserId(req)) throw new HttpError(403, FORBIDDEN);
    return post;
  }

  // ?page=&limit=&order=newest|oldest&author=<id>
  router.get('/posts', async (req, res) => {
    const { skip, limit } = paginate(req.query);
    const order = req.query.order === 'oldest' ? 1 : -1;
    const posts = await Post.find(authorFilter(req.query))
      .populate(populateUser('user', { name: 1 }))
      .sort({ created: order, _id: order })
      .skip(skip)
      .limit(limit);
    const counts = await countComments(posts.map(post => post._id));
    res.json(
      posts.map(post => ({ ...post.toJSON(), commentCount: counts.get(String(post._id)) ?? 0 }))
    );
  });

  router.get('/posts/count', async (req, res) => {
    res.json(await Post.countDocuments(authorFilter(req.query)));
  });

  router.post(
    '/posts',
    requireConfirmedEmail,
    writeLimiters.posts,
    formFields(upload),
    async (req, res) => {
      const body = fields(req);
      const imageSrc = requireString(body, 'imageSrc');
      await requireUsableUpload(uploadsDir, imageSrc, currentUserId(req), { allowEmpty: false });
      const post = await Post.create({
        ...pickStrings(body, EDITABLE_POST_FIELDS),
        imageSrc,
        user: currentUserId(req)
      });
      res.status(201).json(await post.populate(populateUser('user')));
    }
  );

  router.get('/posts/:id', async (req, res) => {
    const post = await Post.findById(idParam(req)).populate(populateUser('user'));
    if (!post) throw new HttpError(404, 'Post not found');
    res.json(post);
  });

  router.patch('/posts/:id', formFields(upload), async (req, res) => {
    const update = pickStrings(fields(req), EDITABLE_POST_FIELDS);
    const own = await findOwnPost(req);
    await requireUsableUpload(uploadsDir, update.imageSrc, currentUserId(req), {
      allowEmpty: false
    });
    const previous = await Post.findByIdAndUpdate(own._id, update, { runValidators: true });
    if (!previous) throw new HttpError(404, 'Post not found');
    if (update.imageSrc && update.imageSrc !== previous.imageSrc) {
      await removeUnusedUpload(uploadsDir, previous.imageSrc);
    }
    res.json(await Post.findById(previous._id));
  });

  // The author, or a moderator removing someone else's post
  router.delete('/posts/:id', async (req, res) => {
    const post = await Post.findById(idParam(req), { user: 1 });
    if (!post) throw new HttpError(404, 'Post not found');
    const userId = currentUserId(req);
    if (String(post.user) !== userId) {
      if (!(await moderation.isModerator(userId))) throw new HttpError(403, FORBIDDEN);
      logger.info(
        { postId: post._id.toString(), moderator: userId },
        'Post removed by a moderator'
      );
    }
    await deletePostCascade(post._id.toString());
    res.status(204).end();
  });

  router.get('/posts/:id/likes', async (req, res) => {
    const post = await Post.findById(idParam(req)).populate(populateUser('likes'));
    if (!post) throw new HttpError(404, 'Post not found');
    res.json(post);
  });

  // PUT likes the post as the signed-in user, DELETE takes the like back; both repeatable
  for (const method of ['put', 'delete'] as const) {
    const guards = onlyForPut(method, requireConfirmedEmail, writeLimiters.likes);
    router[method]('/posts/:id/likes', ...guards, async (req, res) => {
      const user = currentUserId(req);
      const update = method === 'put' ? { $addToSet: { likes: user } } : { $pull: { likes: user } };
      const post = await Post.findByIdAndUpdate(idParam(req), update, { returnDocument: 'after' });
      if (!post) throw new HttpError(404, 'Post not found');
      if (method === 'put') {
        await notify(pushNotification, {
          recipient: String(post.user),
          actor: user,
          type: 'post-like',
          post: post._id.toString()
        });
      }
      res.json(post);
    });
  }

  return router;
}
