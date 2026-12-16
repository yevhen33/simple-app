import { describe, expect, it } from 'vitest';
import { createTokenBucket } from './lib/tokenBucket.ts';

describe('createTokenBucket', () => {
  it('allows a burst up to capacity, then refills over time', () => {
    let time = 0;
    const take = createTokenBucket({ capacity: 3, refillPerSecond: 2 }, () => time);

    expect([take(), take(), take(), take()]).toEqual([true, true, true, false]);
    time += 500; // one token back
    expect([take(), take()]).toEqual([true, false]);
    time += 60_000; // never more than capacity
    expect([take(), take(), take(), take()]).toEqual([true, true, true, false]);
  });
});
