import { describe, expect, it } from 'vitest';
import { parseHash, resolveRoute } from './router.ts';
import { notFound, routes } from './routs.ts';

describe('parseHash', () => {
  it.each([
    ['', { path: '/', params: '' }],
    ['#/', { path: '/', params: '' }],
    ['#feed', { path: 'feed', params: '' }],
    ['#comments:abc123', { path: 'comments', params: 'abc123' }]
  ])('%s', (hash, expected) => {
    expect(parseHash(hash)).toEqual(expected);
  });
});

describe('resolveRoute', () => {
  it('finds known pages', () => {
    expect(resolveRoute('feed')).toBe(routes.get('feed'));
  });

  it('falls back to 404 for unknown and prototype keys', () => {
    expect(resolveRoute('nope')).toBe(notFound);
    expect(resolveRoute('constructor')).toBe(notFound);
    expect(resolveRoute('__proto__')).toBe(notFound);
  });
});
