import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Post } from '../../types.ts';
import { DataService } from './dataService.ts';
import { PostService } from './post-service/postService.ts';
import { userDelete } from './user-service/userDelete.ts';

const post: Post = {
  _id: 'p1',
  titlePost: '',
  descriptionPost: '',
  imageSrc: '',
  created: '',
  user: 'u2',
  likes: ['u2']
};

beforeEach(() => {
  localStorage.clear();
  window.location.hash = '';
  DataService.installCurrentUser({ _id: 'u1', login: 'a@b.c', name: 'Ann', foto: '' });
});

describe('PostService.postLike', () => {
  function likeButton(liked: boolean) {
    const like = document.createElement('div');
    like.dataset.post = 'p1';
    like.classList.toggle('like', liked);
    const counter = document.createElement('span');
    return { like, counter };
  }

  it('adds the current user once', async () => {
    vi.spyOn(DataService, 'findPostID').mockResolvedValue({ ...post, likes: ['u2', 'u1'] });
    const updateLikes = vi.spyOn(DataService, 'updateLikes').mockResolvedValue(post);
    const { like, counter } = likeButton(false);

    await PostService.postLike(like, counter);

    expect(updateLikes).toHaveBeenCalledWith('p1', ['u2', 'u1']);
    expect(like.classList.contains('like')).toBe(true);
    expect(counter.textContent).toBe('2');
  });

  it('removes the like', async () => {
    vi.spyOn(DataService, 'findPostID').mockResolvedValue({ ...post, likes: ['u2', 'u1'] });
    const updateLikes = vi.spyOn(DataService, 'updateLikes').mockResolvedValue(post);
    const { like, counter } = likeButton(true);

    await PostService.postLike(like, counter);

    expect(updateLikes).toHaveBeenCalledWith('p1', ['u2']);
    expect(like.classList.contains('like')).toBe(false);
    expect(counter.textContent).toBe('1');
  });
});

describe('PostService.showLikes', () => {
  it('lists likers with escaped names and closes on click', () => {
    const card = document.createElement('div');
    card.className = 'feed-post';
    const counter = document.createElement('span');
    card.append(counter);

    PostService.showLikes(
      counter,
      '.feed-post',
      [{ _id: 'u2', name: '<b>Bob</b>', foto: '' }],
      'Likes'
    );

    expect(card.querySelector('b')).toBeNull();
    expect(card.querySelector('.feed-popup_user_name')?.textContent).toBe('<b>Bob</b>');
    (card.querySelector('.feed-popup_close') as HTMLElement).click();
    expect(card.querySelector('.feed-popup')).toBeNull();
  });
});

describe('userDelete', () => {
  function button(userId: string) {
    const wrapper = document.createElement('div');
    wrapper.className = 'user';
    const btn = document.createElement('button');
    btn.dataset.user = userId;
    wrapper.append(btn);
    document.body.replaceChildren(wrapper);
    return btn;
  }

  it('signs out after deleting yourself', async () => {
    vi.spyOn(DataService, 'deleteUser').mockResolvedValue('Delete');
    await userDelete(button('u1'), '#login');

    expect(DataService.getCurrent()).toBeNull();
    expect(window.location.hash).toBe('#login');
  });

  it('stays signed in after deleting someone else', async () => {
    vi.spyOn(DataService, 'deleteUser').mockResolvedValue('Delete');
    await userDelete(button('u2'), '#all');

    expect(DataService.getCurrent()?._id).toBe('u1');
    expect(document.querySelector('.user')).toBeNull();
    expect(window.location.hash).toBe('#all');
  });
});
