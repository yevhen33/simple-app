export interface TokenBucketOptions {
  /** Largest burst allowed at once. */
  capacity: number;
  /** Tokens added back per second. */
  refillPerSecond: number;
}

/** Returns a function that spends one token and says whether one was available. */
export function createTokenBucket(
  { capacity, refillPerSecond }: TokenBucketOptions,
  now: () => number = Date.now
): () => boolean {
  let tokens = capacity;
  let last = now();
  return () => {
    const current = now();
    tokens = Math.min(capacity, tokens + ((current - last) / 1000) * refillPerSecond);
    last = current;
    if (tokens < 1) return false;
    tokens -= 1;
    return true;
  };
}
