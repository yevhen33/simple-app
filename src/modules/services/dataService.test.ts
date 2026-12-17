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

beforeEach(() => {
  DataService.clearSession();
  localStorage.clear();
});
afterEach(() => vi.unstubAllGlobals());

describe('sendRequest', () => {
  it('puts filters in the query string under /api and skips undefined values', async () => {
    const fetchMock = mockFetch(200, []);
    await DataService.filterPostsId('u1');

    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(url).toBe('/api/posts?author=u1');
    expect(init?.method).toBe('GET');
    expect(init?.body).toBeUndefined();
  });

  it('sends JSON bodies', async () => {
    const fetchMock = mockFetch(200, {});
    await DataService.editComment('c1', 'hello');

    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(url).toBe('/api/comments/c1');
    expect(init?.method).toBe('PATCH');
    expect(new Headers(init?.headers).get('Content-Type')).toBe('application/json');
    expect(JSON.parse(String(init?.body))).toEqual({ content: 'hello' });
  });

  it('likes with PUT and unlikes with DELETE, never saying who the user is', async () => {
    const fetchMock = mockFetch(200, {});
    await DataService.updateLikes('p1', true);
    await DataService.updateLikes('p1', false);

    const calls = fetchMock.mock.calls.map(([url, init]) => [url, init?.method, init?.body]);
    expect(calls).toEqual([
      ['/api/posts/p1/likes', 'PUT', undefined],
      ['/api/posts/p1/likes', 'DELETE', undefined]
    ]);
  });

  it('escapes ids in paths', async () => {
    const fetchMock = mockFetch(200, {});
    await DataService.findCommentID('../users');
    expect(fetchMock.mock.calls[0]?.[0]).toBe('/api/comments/..%2Fusers');
  });

  it('uploads images as multipart and returns the stored name', async () => {
    const fetchMock = mockFetch(201, { name: 'user-1.png' });
    const name = await DataService.uploadUserImg(new File(['x'], 'a.png', { type: 'image/png' }));

    expect(name).toBe('user-1.png');
    const body = fetchMock.mock.calls[0]?.[1]?.body as FormData;
    expect(body.get('image')).toBeInstanceOf(File);
  });

  it('reads a wrong login as false and a missing record as null', async () => {
    mockFetch(401, { error: 'Wrong login or password' });
    expect(await DataService.findUser({ login: 'a', password: 'b' })).toBe(false);
    mockFetch(404, { error: 'Not found' });
    expect(await DataService.findPostID('p1')).toBeNull();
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
    DataService.installCurrentUser({ _id: '1', login: 'a@b.c', name: 'Ann', photo: '' });
    window.location.hash = '#feed';
    mockFetch(401, { error: 'Not signed in' });

    const error = await DataService.getAllPosts().catch((err: unknown) => err);

    expect(error).toMatchObject({ status: 401 });
    expect(DataService.getCurrent()).toBeNull();
    expect(window.location.hash).toBe('#login');
  });

  it('keeps the stored user on other errors', async () => {
    DataService.installCurrentUser({ _id: '1', login: 'a@b.c', name: 'Ann', photo: '' });
    mockFetch(403, { error: 'Forbidden' });

    await DataService.getAllPosts().catch(() => undefined);
    expect(DataService.getCurrent()?.name).toBe('Ann');
  });
});

describe('local state', () => {
  it('stores and clears the session', () => {
    DataService.installCurrentUser({ _id: '1', login: 'a@b.c', name: 'Ann', photo: '' });
    DataService.installPaginationLimit(3);
    expect(DataService.getCurrent()?.name).toBe('Ann');

    DataService.clearSession();
    expect(DataService.getCurrent()).toBeNull();
    expect(DataService.getPaginationLimit()).toBeNull();
  });

  it('ignores corrupted or unexpected values', () => {
    localStorage.setItem('filterPosts', '"constructor"');
    localStorage.setItem('currentPagePosts', '-2');

    expect(DataService.getFilterPosts()).toBeNull();
    expect(DataService.getCurrentPagePosts()).toBeNull();
  });

  it('never keeps the signed-in user in localStorage, and removes the old copy on sign-out', () => {
    localStorage.setItem('currentUser', JSON.stringify({ _id: 'old', name: 'Old' }));
    DataService.clearSession();
    DataService.installCurrentUser({ _id: '1', login: 'a@b.c', name: 'Ann', photo: '' });

    expect(DataService.getCurrent()?.name).toBe('Ann');
    // Only the cross-tab signal is left, and it says nothing about the user
    expect(Object.keys(localStorage)).toEqual(['sessionChanged']);
    expect(localStorage.getItem('sessionChanged')).toMatch(/^\d+$/);
  });

  it('tells other tabs about a sign-in or sign-out, but not about its own reload', async () => {
    const before = localStorage.getItem('sessionChanged');
    mockFetch(200, { _id: 'u1', login: 'a@b.c', name: 'Ann', photo: '' });
    await DataService.loadCurrentUser();
    expect(localStorage.getItem('sessionChanged')).toBe(before);

    const callback = vi.fn();
    DataService.onSessionChangedElsewhere(callback);
    window.dispatchEvent(new StorageEvent('storage', { key: 'paginationLimit' }));
    expect(callback).not.toHaveBeenCalled();
    window.dispatchEvent(new StorageEvent('storage', { key: 'sessionChanged' }));
    expect(callback).toHaveBeenCalledOnce();
  });
});

describe('loadCurrentUser', () => {
  it('takes the signed-in user from /api/me', async () => {
    const fetchMock = mockFetch(200, {
      _id: 'u1',
      login: 'a@b.c',
      name: 'Ann',
      photo: 'user-1.png',
      gender: '',
      date: '',
      created: ''
    });

    const user = await DataService.loadCurrentUser();

    expect(fetchMock).toHaveBeenCalledWith('/api/me');
    expect(user).toEqual({
      _id: 'u1',
      login: 'a@b.c',
      name: 'Ann',
      photo: 'user-1.png',
      // A server without the fields: counted as confirmed, not a moderator
      emailVerified: true,
      isModerator: false
    });
    expect(DataService.getCurrent()).toEqual(user);
  });

  it('being signed out on a public page does not redirect', async () => {
    mockFetch(401, { error: 'Not signed in' });
    window.location.hash = '#register';

    expect(await DataService.loadCurrentUser()).toBeNull();
    expect(window.location.hash).toBe('#register');
  });

  it('reports server errors instead of guessing', async () => {
    mockFetch(500, { error: 'boom' });
    await expect(DataService.loadCurrentUser()).rejects.toMatchObject({ status: 500 });
  });
});
