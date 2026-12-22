import { ChatMessage } from '../models/ChatMessage.ts';
import { Comment } from '../models/Comment.ts';
import { Notification } from '../models/Notification.ts';
import { Post } from '../models/Post.ts';
import { Report, deleteReportsFor } from '../models/Report.ts';
import { User } from '../models/User.ts';
import type { SessionEnded } from './auth.ts';
import { removeUnusedUpload } from './images.ts';
import { logger } from './logger.ts';
import { removeUpload } from './uploads.ts';

/** Deletes a post with its comments, the reports and notifications about them, and its unshared image. */
export async function deletePostCascade(uploadsDir: string, postId: string): Promise<void> {
  const post = await Post.findByIdAndDelete(postId);
  if (!post) return;
  const comments = await Comment.find({ post: post._id }, { _id: 1 });
  await deleteReportsFor([post._id.toString(), ...comments.map(comment => String(comment._id))]);
  await Notification.deleteMany({ post: post._id });
  await Comment.deleteMany({ post: post._id });
  await removeUnusedUpload(uploadsDir, post.imageSrc);
}

/**
 * Removes an account and everything it left behind. No transactions on a standalone
 * MongoDB: every step is safe to repeat, and the account goes last, so after a crash
 * running it again finishes the job.
 */
export async function deleteAccount(uploadsDir: string, userId: string): Promise<void> {
  const user = await User.findById(userId);
  if (!user) return;

  const posts = await Post.find({ user: user._id }, { _id: 1 });
  for (const post of posts) await deletePostCascade(uploadsDir, String(post._id));

  const ownComments = await Comment.find({ author: user._id, parentId: { $in: [null, ''] } });
  const ownCommentIds = ownComments.map(c => c._id.toString());
  const goneComments = await Comment.find(
    { $or: [{ author: user._id }, { parentId: { $in: ownCommentIds } }] },
    { _id: 1 }
  );
  await deleteReportsFor(goneComments.map(c => String(c._id)));
  await Report.deleteMany({ reporter: user._id });
  await Notification.deleteMany({ $or: [{ recipient: user._id }, { actor: user._id }] });
  await Comment.deleteMany({ parentId: { $in: ownCommentIds } });
  await Comment.deleteMany({ author: user._id });
  await ChatMessage.deleteMany({ author: user._id });
  await Post.updateMany({ likes: user._id }, { $pull: { likes: user._id } });
  await Comment.updateMany({ likes: user._id }, { $pull: { likes: user._id } });
  await removeUpload(uploadsDir, user.photo);
  await User.deleteOne({ _id: user._id });
}

/** An address nobody confirmed within this time is freed for its real owner. */
export const UNCONFIRMED_ACCOUNT_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const UNCONFIRMED_CLEANUP_INTERVAL_MS = 60 * 60 * 1000;

/** Deletes accounts still unconfirmed after the TTL; returns how many. */
export async function removeUnconfirmedAccounts(
  uploadsDir: string,
  onSessionEnded?: (ended: SessionEnded) => void,
  now = Date.now()
): Promise<number> {
  const stale = await User.find(
    { emailVerified: false, created: { $lt: new Date(now - UNCONFIRMED_ACCOUNT_TTL_MS) } },
    { _id: 1 }
  );
  for (const user of stale) {
    const id = String(user._id);
    await deleteAccount(uploadsDir, id);
    onSessionEnded?.({ userId: id });
  }
  return stale.length;
}

export function scheduleUnconfirmedCleanup(
  uploadsDir: string,
  onSessionEnded?: (ended: SessionEnded) => void
): () => void {
  const run = (): void => {
    removeUnconfirmedAccounts(uploadsDir, onSessionEnded)
      .then(count => {
        if (count > 0) logger.info({ count }, 'Removed accounts never confirmed');
      })
      .catch((err: unknown) => logger.error({ err }, 'Unconfirmed account cleanup failed'));
  };
  run();
  const timer = setInterval(run, UNCONFIRMED_CLEANUP_INTERVAL_MS);
  timer.unref();
  return () => clearInterval(timer);
}
