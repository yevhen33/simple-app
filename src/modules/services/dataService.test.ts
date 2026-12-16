import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError, DataService } from './dataService.ts';

function mockFetch(status: number, body: unknown) {
  const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
    new Response(JSON.stringify(body), {
      status,
      headers: { 'Content-Type': 'application/json' }
    })
  );
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

beforeEach(() => localStorage.clear());
afterEach(() => vi.unstubAllGlobals());

describe('sendRequest', () => {
  it('posts fields as FormData under /api and skips undefined values', async () => {
    const fetchMock = mockFetch(200, []);
    await DataService.filterPostsId('u1');

    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(url).toBe('/api/get-posts-id');
    expect(init?.method).toBe('POST');
    const body = init?.body as FormData;
    expect(body.get('_id')).toBe('u1');
    expect(body.has('limit')).toBe(false);
  });

  it('sends likes as a JSON array', async () => {
    const fetchMock = mockFetch(200, {});
    await DataService.updateLikes('p1', ['a', 'b']);
    const body = fetchMock.mock.calls[0]?.[1]?.body as FormData;
    expect(body.get('likes')).toBe('["a","b"]');
  });

  it('throws ApiError with the server message on failure', async () => {
    mockFetch(409, { error: 'User already exists' });
    const error = await DataService.addNewUser({ login: 'a', name: 'b', password: 'c' }).catch(
      (err: unknown) => err
    );
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ status: 409, message: 'User already exists' });
  });
});

describe('signed-out handling', () => {
  it('on 401 clears the stored user and goes to the login page', async () => {
    DataService.installCurrentUser({ _id: '1', login: 'a@b.c', name: 'Ann', foto: '' });
    window.location.hash = '#feed';
    mockFetch(401, { error: 'Not signed in' });

    const error = await DataService.getAllPosts().catch((err: unknown) => err);

    expect(error).toMatchObject({ status: 401 });
    expect(DataService.getCurrent()).toBeNull();
    expect(window.location.hash).toBe('#login');
  });

  it('keeps the stored user on other errors', async () => {
    DataService.installCurrentUser({ _id: '1', login: 'a@b.c', name: 'Ann', foto: '' });
    mockFetch(403, { error: 'Forbidden' });

    await DataService.getAllPosts().catch(() => undefined);
    expect(DataService.getCurrent()?.name).toBe('Ann');
  });
});

describe('local state', () => {
  it('stores and clears the session', () => {
    DataService.installCurrentUser({ _id: '1', login: 'a@b.c', name: 'Ann', foto: '' });
    DataService.installPaginationLimit(3);
    expect(DataService.getCurrent()?.name).toBe('Ann');

    DataService.clearSession();
    expect(DataService.getCurrent()).toBeNull();
    expect(DataService.getPaginationLimit()).toBeNull();
  });

  it('ignores corrupted or unexpected values', () => {
    localStorage.setItem('currentUser', '{oops');
    localStorage.setItem('filterPosts', '"constructor"');
    localStorage.setItem('currentPagePosts', '-2');

    expect(DataService.getCurrent()).toBeNull();
    expect(DataService.getFilterPosts()).toBeNull();
    expect(DataService.getCurrentPagePosts()).toBeNull();
    expect(localStorage.getItem('currentUser')).toBeNull();
  });
});
