import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { FeedPost } from '../../../types.ts';
import { DataService } from '../../services/dataService.ts';
import { PostService } from '../../services/post-service/postService.ts';
import { allUsersPage } from './allUsersPage.ts';
import { changeUser } from './changeUserPage.ts';
import { feedPosts } from './feedPostsPage.ts';
import { formComment } from './form-content/formComment.ts';
import { loginContent } from './form-content/formLogin.ts';
import { postContent } from './form-content/formNewPost.ts';
import { getPageItemsForTest } from './paginationTestHelper.ts';

const XSS = '<img src=x onerror="window.__pwned = true">';

const post: FeedPost = {
  _id: 'p1',
  title: XSS,
  description: XSS,
  imageSrc: 'user-1.png',
  created: '2026-01-01T00:00:00Z',
  user: { _id: 'u1', name: XSS },
  likes: ['u1'],
  commentCount: 0
};

beforeEach(() => {
  // The signed-in user lives in module memory, so clearing localStorage is not enough
  DataService.clearSession();
  localStorage.clear();
  DataService.installCurrentUser({ _id: 'u1', login: 'a@b.c', name: 'Ann', photo: '' });
});

describe('feedPosts', () => {
  it('renders user content as text, never as markup', async () => {
    const card = await feedPosts(post, DataService, PostService);

    expect(card.querySelectorAll('img[onerror]')).toHaveLength(0);
    expect(card.querySelector('.feed-post_title')?.textContent).toBe(XSS);
    expect(card.querySelector('.feed-post_name')?.textContent).toBe(XSS);
  });

  it('shows the comment count that came with the post, without asking for it', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    const some = await feedPosts({ ...post, commentCount: 3 }, DataService, PostService);
    const none = await feedPosts(post, DataService, PostService);

    expect(some.querySelector('.feed-post_counter')?.textContent).toContain('Comments: 3');
    expect(none.querySelector('.feed-post_counter')?.textContent).not.toContain('Comments');
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('shows owner actions and the liked state for the author', async () => {
    const card = await feedPosts(post, DataService, PostService);

    expect(card.querySelector('[data-event="post-delete"]')).not.toBeNull();
    expect(card.querySelector('.feed-post_like')?.classList.contains('like')).toBe(true);
  });

  it('hides owner actions from other users', async () => {
    const card = await feedPosts(
      { ...post, user: { _id: 'u2', name: 'Bob' } },
      DataService,
      PostService
    );
    expect(card.querySelector('[data-event="post-delete"]')).toBeNull();
  });
});

describe('paginationView', () => {
  it('stores the clicked page and disables prev on the first page', () => {
    const { wrapper, stored } = getPageItemsForTest(1, 3);
    const [prev, , second] = wrapper.querySelectorAll<HTMLElement>('.pagination-item');

    expect(prev?.classList.contains('active')).toBe(true);
    second?.click();
    expect(stored()).toBe(2);
  });
});

describe('allUsersPage', () => {
  it('shows only the name and photo, links to the profile, has no buttons', () => {
    const card = allUsersPage({ _id: 'u2', name: 'Bob', photo: '' });

    expect(card.textContent?.trim()).toBe('Bob');
    expect(card.querySelector('button')).toBeNull();
    expect(card.querySelector('a')?.getAttribute('href')).toBe('#user:u2');
  });

  it('escapes the name', () => {
    const card = allUsersPage({ _id: 'u2', name: XSS, photo: '' });
    expect(card.querySelector('img[onerror]')).toBeNull();
  });
});

describe('changeUser page', () => {
  it("shows the error page for someone else's profile", async () => {
    vi.spyOn(DataService, 'findUserID').mockResolvedValue({ _id: 'u2', name: 'Bob', photo: '' });
    const page = await changeUser('u2', DataService);
    expect(page.classList.contains('err')).toBe(true);
  });

  it('shows the form for your own profile', async () => {
    vi.spyOn(DataService, 'findUserID').mockResolvedValue({
      _id: 'u1',
      login: 'a@b.c',
      name: 'Ann',
      photo: '',
      gender: '',
      date: '',
      created: ''
    });
    const page = await changeUser('u1', DataService);
    expect(page.querySelector('form#user-change')).not.toBeNull();
  });
});

describe('form limits', () => {
  it('lets older, shorter passwords through the login form', () => {
    const form = document.createElement('form');
    form.innerHTML = loginContent;
    expect(form.querySelector('#password')?.getAttribute('data-validate')).toBe('required');
  });

  it('caps text fields at the server limits', () => {
    const form = document.createElement('form');
    form.innerHTML = postContent() + formComment();
    expect(form.querySelector('#title')?.getAttribute('maxlength')).toBe('100');
    expect(form.querySelector('#description')?.getAttribute('maxlength')).toBe('2000');
    expect(form.querySelector('[name="content"]')?.getAttribute('maxlength')).toBe('1000');
  });
});
