import { Router } from 'express';
import { deleteReportsFor } from '../models/Report.ts';
import { logger } from '../lib/logger.ts';
import mongoose from 'mongoose';
import { currentUserId, requireAuth } from '../lib/auth.ts';
import { requireConfirmedEmail } from '../lib/emailConfirmation.ts';
import { HttpError } from '../lib/httpError.ts';
import {
  FORBIDDEN,
  MAX_REPLIES_PER_PAGE,
  fields,
  idParam,
  optionalString,
  paginate,
  populateUser,
  requireString
} from '../lib/requests.ts';
import { Comment } from '../models/Comment.ts';
import { Post } from '../models/Post.ts';
import { formFields, type RouteContext } from './context.ts';

/**
 * A reply must answer a top-level comment of the same post
 * (the client shows one level of replies).
 */
async function requireParent(postId: string, parentId: string): Promise<void> {
  if (!mongoose.isObjectIdOrHexString(parentId)) throw new HttpError(400, 'Invalid parent comment');
  const parent = await Comment.findById(parentId, { post: 1, parentId: 1 });
  if (!parent) throw new HttpError(400, 'Parent comment not found');
  if (!parent.post.equals(postId))
    throw new HttpError(400, 'Parent comment belongs to another post');
  if (parent.parentId) throw new HttpError(400, 'Replies can only answer top-level comments');
}

/** Comments of a post, and single comments with their likes. */
export function commentRoutes({ upload, moderation }: RouteContext): Router {
  const router = Router();
  router.use(['/posts/:id/comments', '/comments'], requireAuth);

  async function findOwnComment(req: Parameters<typeof currentUserId>[0]) {
    const comment = await Comment.findById(idParam(req));
    if (!comment) throw new HttpError(404, 'Comment not found');
    if (String(comment.author) !== currentUserId(req)) throw new HttpError(403, FORBIDDEN);
    return comment;
  }

  // One page of top-level comments, oldest first, together with their replies
  router.get('/posts/:id/comments', async (req, res) => {
    const post = idParam(req);
    const { skip, limit } = paginate(req.query);
    const topLevel = await Comment.find({ post, parentId: { $in: [null, ''] } })
      .populate(populateUser('author'))
      .sort({ created: 1, _id: 1 })
      .skip(skip)
      .limit(limit);
    const replies = await Comment.find({
      post,
      parentId: { $in: topLevel.map(comment => comment._id.toString()) }
    })
      .populate(populateUser('author'))
      .sort({ created: 1, _id: 1 })
      .limit(MAX_REPLIES_PER_PAGE);
    res.json([...topLevel, ...replies]);
  });

  router.get('/posts/:id/comments/count', async (req, res) => {
    res.json(await Comment.countDocuments({ post: idParam(req) }));
  });

  router.post(
    '/posts/:id/comments',
    requireConfirmedEmail,
    formFields(upload),
    async (req, res) => {
      const postId = idParam(req);
      if (!(await Post.exists({ _id: postId }))) throw new HttpError(404, 'Post not found');
      const body = fields(req);
      const parentId = optionalString(body, 'parentId') || undefined;
      if (parentId !== undefined) await requireParent(postId, parentId);
      const comment = await Comment.create({
        content: requireString(body, 'content'),
        author: currentUserId(req),
        post: postId,
        parentId: parentId
      });
      await comment.populate([populateUser('author'), { path: 'post' }]);
      res.status(201).json(comment);
    }
  );

  router.get('/comments/:id', async (req, res) => {
    const comment = await Comment.findById(idParam(req));
    if (!comment) throw new HttpError(404, 'Comment not found');
    res.json(comment);
  });

  router.patch('/comments/:id', formFields(upload), async (req, res) => {
    const own = await findOwnComment(req);
    const comment = await Comment.findByIdAndUpdate(
      own._id,
      { content: requireString(fields(req), 'content') },
      { returnDocument: 'after', runValidators: true }
    );
    if (!comment) throw new HttpError(404, 'Comment not found');
    res.json(comment);
  });

  // The author, or a moderator removing someone else's comment
  router.delete('/comments/:id', async (req, res) => {
    const comment = await Comment.findById(idParam(req));
    if (!comment) throw new HttpError(404, 'Comment not found');
    const userId = currentUserId(req);
    if (String(comment.author) !== userId) {
      if (!(await moderation.isModerator(userId))) throw new HttpError(403, FORBIDDEN);
      logger.info(
        { commentId: comment._id.toString(), moderator: userId },
        'Comment removed by a moderator'
      );
    }
    const replies = await Comment.find({ parentId: comment._id.toString() }, { _id: 1 });
    await deleteReportsFor([comment._id.toString(), ...replies.map(reply => String(reply._id))]);
    await comment.deleteOne();
    await Comment.deleteMany({ parentId: comment._id.toString() });
    res.status(204).end();
  });

  router.get('/comments/:id/likes', async (req, res) => {
    const comment = await Comment.findById(idParam(req)).populate(populateUser('likes'));
    if (!comment) throw new HttpError(404, 'Comment not found');
    res.json(comment);
  });

  // PUT likes the comment as the signed-in user, DELETE takes the like back
  for (const method of ['put', 'delete'] as const) {
    router[method]('/comments/:id/likes', async (req, res) => {
      const user = currentUserId(req);
      const update = method === 'put' ? { $addToSet: { likes: user } } : { $pull: { likes: user } };
      const comment = await Comment.findByIdAndUpdate(idParam(req), update, {
        returnDocument: 'after'
      });
      if (!comment) throw new HttpError(404, 'Comment not found');
      res.json(comment.likes);
    });
  }

  return router;
}
