import type { Logger } from 'pino';
import { Post } from '../models/Post.ts';
import { User } from '../models/User.ts';

const PREFIX = 'uploads/';

/** `field` without its leading "uploads/", as an aggregation update expression. */
function withoutPrefix(field: string) {
  const value = `$${field}`;
  return {
    $substrCP: [value, PREFIX.length, { $subtract: [{ $strLenCP: value }, PREFIX.length] }]
  };
}

/**
 * Clients before 2.0 stored image names as "uploads/<file>". Rewrites them to the bare
 * name the rest of the server expects; safe to run on every start (it finds nothing twice).
 */
export async function stripUploadsPrefix(log: Logger): Promise<void> {
  const prefixed = { $regex: /^uploads\// };
  const [users, posts] = await Promise.all([
    User.updateMany({ photo: prefixed }, [{ $set: { photo: withoutPrefix('photo') } }], {
      updatePipeline: true
    }),
    Post.updateMany({ imageSrc: prefixed }, [{ $set: { imageSrc: withoutPrefix('imageSrc') } }], {
      updatePipeline: true
    })
  ]);
  if (users.modifiedCount + posts.modifiedCount > 0) {
    log.info(
      { users: users.modifiedCount, posts: posts.modifiedCount },
      'Removed the old "uploads/" prefix from image names'
    );
  }
}
