import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { FeedPost } from '../../../../types.ts';
import { DataService } from '../../../services/dataService.ts';
import { profilePage } from './profileView.ts';

const post = (id: string): FeedPost => ({
  _id: id,
  title: `Post ${id}`,
  description: '',
  imageSrc: 'p.png',
  created: '2026-01-01T00:00:00.000Z',
  user: { _id: 'u2', name: 'Bob' },
  likes: []
});

beforeEach(() => {
  document.body.innerHTML = '<header></header><main id="root"></main>';
  DataService.installCurrentUser({ _id: 'u1', login: 'ann@example.com', name: 'Ann', photo: '' });
  vi.spyOn(DataService, 'countCommentsPost').mockResolvedValue(0);
});
afterEach(() => vi.restoreAllMocks());

describe('profile page', () => {
  it("shows the user's name, photo and posts", async () => {
    vi.spyOn(DataService, 'findUserID').mockResolvedValue({
      _id: 'u2',
      name: 'Bob',
      photo: 'bob.png'
    });
    vi.spyOn(DataService, 'countMyPosts').mockResolvedValue(2);
    const list = vi.spyOn(DataService, 'filterPostsId').mockResolvedValue([post('p1'), post('p2')]);

    const page = await profilePage.render('u2');

    expect(list).toHaveBeenCalledWith('u2', 1, 20);
    expect(page.querySelector('h1')?.textContent).toBe('Bob');
    expect(page.querySelector('.profile img')?.getAttribute('src')).toBe('bob.png');
    expect(page.querySelector('.profile-posts')?.textContent).toBe('Posts: 2');
    expect(page.querySelectorAll('.feed-post')).toHaveLength(2);
    // Someone else's posts: no edit or delete buttons
    expect(page.querySelector('[data-event=post-delete]')).toBeNull();
  });

  it('shows the 404 page for an unknown user', async () => {
    vi.spyOn(DataService, 'findUserID').mockResolvedValue(null);
    const page = await profilePage.render('missing');
    expect(page.textContent).toContain('Page not found');
  });
});
