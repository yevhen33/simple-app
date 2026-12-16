import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DataService } from '../services/dataService.ts';
import { locationHandler } from './router.ts';
import { routes } from './routs.ts';

beforeEach(() => {
  // The signed-in user lives in module memory, so clearing localStorage is not enough
  DataService.clearSession();
  localStorage.clear();
  document.head.innerHTML = '<meta name="description" content="">';
  document.body.innerHTML = '<header></header><main id="root"></main>';
});

async function go(hash: string) {
  window.location.hash = hash;
  await locationHandler();
}

describe('locationHandler', () => {
  it('sends signed-out visitors to the login page', async () => {
    await go('#feed');
    expect(window.location.hash).toBe('#login');
  });

  it('a user left in localStorage by an older version does not open private pages', async () => {
    localStorage.setItem('currentUser', JSON.stringify({ _id: 'u1', name: 'Ann' }));
    await go('#feed');
    expect(window.location.hash).toBe('#login');
  });

  it('renders the page, its title and description', async () => {
    await go('#login');
    expect(document.querySelector('#root form#user-login')).not.toBeNull();
    expect(document.title).toBe('Log in | App');
    expect(document.querySelector('meta[name="description"]')?.getAttribute('content')).toBe(
      'Log in Page'
    );
  });

  it('shows 404 for unknown pages', async () => {
    await go('#does-not-exist');
    expect(document.querySelector('#root .err')).not.toBeNull();
  });

  it('lets the page clean up when leaving it', async () => {
    DataService.installCurrentUser({ _id: 'u1', login: 'a@b.c', name: 'Ann', foto: '' });
    const page = routes.get('/');
    if (!page) throw new Error('missing route');
    const destroy = vi.fn();
    page.template.destroy = destroy;

    await go('#/');
    await go('#login');

    expect(destroy).toHaveBeenCalledTimes(1);
    delete page.template.destroy;
  });

  it('falls back to 404 if a page fails to render', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    DataService.installCurrentUser({ _id: 'u1', login: 'a@b.c', name: 'Ann', foto: '' });
    vi.spyOn(DataService, 'getUsersList').mockRejectedValue(new Error('offline'));

    await go('#all');
    expect(document.querySelector('#root .err')).not.toBeNull();
  });
});

describe('comments page', () => {
  it('still renders when one comment cannot be shown', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    DataService.installCurrentUser({ _id: 'u1', login: 'a@b.c', name: 'Ann', foto: '' });
    const author = { _id: 'u2', name: 'Bob', foto: '' };
    vi.spyOn(DataService, 'getCommentTitle').mockResolvedValue({
      _id: 'p1',
      titlePost: 'Post',
      descriptionPost: '',
      imageSrc: '',
      created: '2026-01-01',
      likes: [],
      user: author
    });
    const comment = {
      _id: 'c1',
      content: 'fine',
      post: 'p1',
      created: '2026-01-01',
      likes: [],
      author
    };
    vi.spyOn(DataService, 'getCommentsPost').mockResolvedValue([
      comment,
      // Data written by older versions can hold a comment without an author
      { ...comment, _id: 'c2', author: null as never }
    ]);

    await go('#comments:p1');

    expect(document.querySelector('#root .err')).toBeNull();
    expect(document.querySelectorAll('#root .comment-elem')).toHaveLength(1);
  });
});
