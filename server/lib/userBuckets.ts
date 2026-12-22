import { createTokenBucket, type TokenBucketOptions } from './tokenBucket.ts';

interface UserBucket {
  spend: () => boolean;
  connections: number;
  forget?: ReturnType<typeof setTimeout>;
}

export interface UserBuckets {
  /** Call for every new connection of the user: all of them spend from the same bucket. */
  connect: (userId: string) => () => boolean;
  disconnect: (userId: string) => void;
}

/** One token bucket per user, however many connections they open. */
export function createUserBuckets(options: TokenBucketOptions): UserBuckets {
  const buckets = new Map<string, UserBucket>();
  /** After this long without spending a bucket is full again, the same as a new one. */
  const refillMs = Math.ceil((options.capacity / options.refillPerSecond) * 1000);

  return {
    connect: userId => {
      const bucket = buckets.get(userId) ?? { spend: createTokenBucket(options), connections: 0 };
      buckets.set(userId, bucket);
      clearTimeout(bucket.forget);
      bucket.connections += 1;
      return bucket.spend;
    },
    disconnect: userId => {
      const bucket = buckets.get(userId);
      if (!bucket) return;
      bucket.connections -= 1;
      if (bucket.connections > 0) return;
      // Not at once: reconnecting must not be a way to get a full bucket
      bucket.forget = setTimeout(() => buckets.delete(userId), refillMs);
      bucket.forget.unref();
    }
  };
}
