import type { Logger } from 'pino';
import { Comment } from '../models/Comment.ts';
import { Post } from '../models/Post.ts';
import { User } from '../models/User.ts';

/** Field names before 2.2, renamed for consistency (issue #32). */
const RENAMES = [
  { model: User, from: 'foto', to: 'photo' },
  { model: Post, from: 'titlePost', to: 'title' },
  { model: Post, from: 'descriptionPost', to: 'description' },
  { model: Comment, from: 'commentID', to: 'parentId' }
] as const;

/** The index on a renamed field; its replacement is built by Mongoose. */
const OLD_INDEX = 'commentID_1';

/**
 * Renames fields stored by earlier versions. Safe to run on every start: documents
 * that already use the new names are not touched.
 */
export async function renameFields(log: Logger): Promise<void> {
  for (const { model, from, to } of RENAMES) {
    const { modifiedCount } = await model.collection.updateMany(
      { [from]: { $exists: true } },
      { $rename: { [from]: to } }
    );
    if (modifiedCount > 0)
      log.info({ collection: model.collection.name, from, to, modifiedCount }, 'Renamed field');
  }
  const indexes = await Comment.collection.indexExists(OLD_INDEX).catch((err: unknown) => {
    // A collection that was never created has no indexes
    if (err instanceof Error && 'codeName' in err && err.codeName === 'NamespaceNotFound')
      return false;
    throw err;
  });
  if (indexes) await Comment.collection.dropIndex(OLD_INDEX);
}
