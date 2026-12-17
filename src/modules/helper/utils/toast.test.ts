import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError, DataService } from '../../services/dataService.ts';
import { CommentService } from '../../services/commentService.ts';
import { PostService } from '../../services/post-service/postService.ts';
import { ERRORSFORM } from '../variables.ts';
import { actionErrorMessage, showToast } from './toast.ts';

const toast = () => document.querySelector<HTMLElement>('#toast');

beforeEach(() => {
  document.body.innerHTML = '';
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('toast', () => {
  it('is a status message that hides itself', () => {
    vi.useFakeTimers();
    showToast('Hello');
    expect(toast()?.getAttribute('role')).toBe('status');
    expect(toast()?.textContent).toBe('Hello');
    vi.advanceTimersByTime(5000);
    expect(toast()?.hidden).toBe(true);
  });

  it('explains refused actions', () => {
    expect(actionErrorMessage(new ApiError(403, 'Email not confirmed'))).toBe(
      ERRORSFORM.emailNotConfirmed
    );
    expect(actionErrorMessage(new ApiError(429, 'Too many'))).toBe(ERRORSFORM.tooOften);
    expect(actionErrorMessage(new Error('offline'))).toMatch(/try again/);
  });
});

describe('a refused like', () => {
  it('on a post is undone on screen', async () => {
    vi.spyOn(DataService, 'updateLikes').mockRejectedValue(new ApiError(429, 'Too many'));
    const like = document.createElement('div');
    like.dataset.post = 'p1';
    const counter = document.createElement('span');
    counter.textContent = '3';

    await expect(PostService.postLike(like, counter)).rejects.toThrow();

    expect(like.classList.contains('like')).toBe(false);
    expect(counter.textContent).toBe('3');
  });

  it('on a comment is undone and explained', async () => {
    vi.spyOn(DataService, 'updateCommentLikes').mockRejectedValue(
      new ApiError(403, 'Email not confirmed')
    );
    const block = CommentService.addLikeBlock({ _id: 'c1', likes: [] }, 'u1');
    document.body.append(block);
    const like = block.querySelector<HTMLElement>('.comment-bottom_like_img');

    like?.click();

    await vi.waitFor(() => expect(toast()?.textContent).toBe(ERRORSFORM.emailNotConfirmed));
    expect(like?.classList.contains('like')).toBe(false);
  });
});
