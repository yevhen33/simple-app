import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createUserBuckets } from './lib/userBuckets.ts';

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

const rate = { capacity: 2, refillPerSecond: 1 };

it('spends from one bucket over all connections of a user, not of others', () => {
  const buckets = createUserBuckets(rate);
  const first = buckets.connect('ann');
  const second = buckets.connect('ann');
  expect([first(), second(), first(), second()]).toEqual([true, true, false, false]);
  expect(buckets.connect('bob')()).toBe(true);
});

it('reconnecting does not refill the bucket', () => {
  const buckets = createUserBuckets(rate);
  const spend = buckets.connect('ann');
  spend();
  spend();
  buckets.disconnect('ann');
  expect(buckets.connect('ann')()).toBe(false);
});

it('forgets a user only once their bucket would be full again', () => {
  const buckets = createUserBuckets(rate);
  const before = buckets.connect('ann');
  buckets.disconnect('ann');
  vi.advanceTimersByTime(1999);
  expect(buckets.connect('ann')).toBe(before);
  buckets.disconnect('ann');
  vi.advanceTimersByTime(2000);
  expect(buckets.connect('ann')).not.toBe(before);
});
