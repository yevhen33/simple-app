import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CommentWithAuthor, FeedPost, PostWithLikes } from '../../../types.ts';
import { imageFilters } from '../../helper/variables.ts';
import { CommentService } from '../../services/commentService.ts';
import { DataService } from '../../services/dataService.ts';
import { bindPostEvents } from '../../services/post-service/postEvents.ts';
import { NO_PHOTO } from '../../helper/variables.ts';
import { PostService } from '../../services/post-service/postService.ts';
import { commentBottom } from './comment-templates/commentBottom.ts';
import { commentChangeView } from './comment-templates/commentChange.ts';
import { CommentReplyView } from './comment-templates/commentReplyView.ts';
import { feedPosts } from './feedPostsPage.ts';
import { FilterView } from './imgFilters/filterView.ts';
import { getPageItemsForTest } from './paginationTestHelper.ts';

const post: FeedPost = {
  _id: 'p1',
  title: 'Title',
  description: '',
  imageSrc: 'p.png',
  created: '2026-01-01T00:00:00Z',
  user: { _id: 'u1', name: 'Ann' },
  likes: []
};

const comment: CommentWithAuthor = {
  _id: 'c1',
  content: 'Hi',
  author: { _id: 'u1', name: 'Ann', photo: '' },
  post: 'p1',
  created: '2026-01-01T00:00:00Z',
  likes: []
};

/** What a screen reader announces as the control's name. */
const nameOf = (element: Element | null | undefined): string | undefined =>
  element?.getAttribute('aria-label') ?? element?.textContent?.trim();

const button = (root: ParentNode, selector: string): HTMLButtonElement => {
  const element = root.querySelector(selector);
  if (!(element instanceof HTMLButtonElement)) throw new Error(`${selector} is not a <button>`);
  return element;
};

beforeEach(() => {
  DataService.clearSession();
  localStorage.clear();
  DataService.installCurrentUser({ _id: 'u1', login: 'a@b.c', name: 'Ann', photo: '' });
  vi.spyOn(DataService, 'countCommentsPost').mockResolvedValue(0);
});

afterEach(() => {
  vi.restoreAllMocks();
  document.body.replaceChildren();
});

describe('post card', () => {
  it('uses real buttons and links with names', async () => {
    const card = await feedPosts(post, DataService, PostService);

    const like = button(card, '.feed-post_like');
    expect(like.type).toBe('button');
    expect(nameOf(like)).toBe('Like');
    expect(like.getAttribute('aria-pressed')).toBe('false');

    const comments = card.querySelector('a.feed-post_comment');
    expect(nameOf(comments)).toBe('Comments');
    expect(comments?.getAttribute('href')).toBe('#comments:p1');

    expect(nameOf(card.querySelector('a.feed-post_edit'))).toBe('Edit post');
    expect(card.querySelector('a.feed-post_edit')?.getAttribute('href')).toBe('#editpost:p1');
    expect(nameOf(button(card, '.feed-post_delete'))).toBe('Delete post');
    expect(card.querySelector('a.feed-img_filter')?.getAttribute('href')).toBe('#photofilter:p1');
    expect(nameOf(button(card, '.feed-post_likes'))).toBe('Like: 0');
  });

  it('keeps icon images out of the accessible names', async () => {
    const card = await feedPosts(post, DataService, PostService);
    const icons = card.querySelectorAll('.feed-post_event img');
    expect(icons).toHaveLength(2);
    for (const icon of icons) {
      expect(icon.getAttribute('alt')).toBe('');
    }
  });

  it('offers the photo filter only to the author', async () => {
    const card = await feedPosts(
      { ...post, user: { _id: 'u2', name: 'Bob' } },
      DataService,
      PostService
    );
    expect(card.querySelector('.feed-img_filter')).toBeNull();
  });

  it('reports the like state with aria-pressed and rolls it back when refused', async () => {
    const update = vi
      .spyOn(DataService, 'updateLikes')
      .mockResolvedValueOnce({ ...post, user: 'u1', likes: ['u1'] })
      .mockRejectedValueOnce(new Error('refused'));
    const card = await feedPosts(post, DataService, PostService);
    const like = button(card, '.feed-post_like');
    const counter = card.querySelector<HTMLElement>('.likes-counter');
    if (!counter) throw new Error('no counter');

    await PostService.postLike(like, counter);
    expect(like.getAttribute('aria-pressed')).toBe('true');
    expect(counter.textContent).toBe('1');

    await expect(PostService.postLike(like, counter)).rejects.toThrow('refused');
    expect(like.getAttribute('aria-pressed')).toBe('true');
    expect(like.classList.contains('like')).toBe(true);
    expect(counter.textContent).toBe('1');
    expect(update).toHaveBeenCalledTimes(2);
  });

  it('offers the likes list only once somebody liked the post', async () => {
    vi.spyOn(DataService, 'updateLikes').mockResolvedValue({ ...post, user: 'u1', likes: ['u1'] });
    const card = await feedPosts(post, DataService, PostService);
    const list = button(card, '.feed-post_likes');
    expect(list.disabled).toBe(true);

    button(card, '.feed-post_like').click();
    await vi.waitFor(() => expect(list.disabled).toBe(false));
    expect(nameOf(list)).toBe('Like: 1');
  });

  it('keeps the post and allows a retry when deleting fails', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.spyOn(DataService, 'deletePost').mockRejectedValue(new Error('offline'));
    const root = document.createElement('div');
    root.append(await feedPosts(post, DataService, PostService));
    bindPostEvents(root);
    const remove = button(root, '.feed-post_delete');

    remove.click();
    expect(remove.disabled).toBe(true);
    await vi.waitFor(() => expect(remove.disabled).toBe(false));
    expect(root.querySelector('.feed-post')).not.toBeNull();
  });

  it('deletes when the icon inside the delete button is clicked', async () => {
    const remove = vi.spyOn(DataService, 'deletePost').mockResolvedValue(null);
    const root = document.createElement('div');
    root.append(await feedPosts(post, DataService, PostService));
    bindPostEvents(root);

    root.querySelector<HTMLElement>('.feed-post_delete img')?.click();
    await vi.waitFor(() => expect(root.querySelector('.feed-post')).toBeNull());
    expect(remove).toHaveBeenCalledWith('p1');
  });
});

describe('likes list', () => {
  const likes: PostWithLikes['likes'] = [{ _id: 'u2', name: 'Bob', photo: '' }];

  const mount = () => {
    const card = document.createElement('div');
    card.className = 'feed-post';
    const opener = document.createElement('button');
    card.append(opener);
    document.body.append(card);
    return { card, opener };
  };
  const pressEscape = () =>
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));

  it('is a labelled dialog that takes focus, closes on Escape and gives focus back', () => {
    const card = document.createElement('div');
    card.className = 'feed-post';
    const opener = document.createElement('button');
    card.append(opener);
    document.body.append(card);
    opener.focus();

    PostService.showLikes(opener, '.feed-post', likes, 'Users like post');
    const dialog = card.querySelector('[role="dialog"]');
    const labelId = dialog?.getAttribute('aria-labelledby') ?? '';
    expect(document.getElementById(labelId)?.textContent).toBe('Users like post');
    expect(document.activeElement).toBe(button(card, '.feed-popup_close'));
    expect(nameOf(document.activeElement)).toBe('Close');

    document.activeElement?.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })
    );
    expect(card.querySelector('.feed-popup')).toBeNull();
    expect(document.activeElement).toBe(opener);
  });

  it('closes with its button and on Escape pressed anywhere on the page', () => {
    const { card, opener } = mount();
    PostService.showLikes(opener, '.feed-post', likes, 'Users like post');
    button(card, '.feed-popup_close').click();
    expect(card.querySelector('.feed-popup')).toBeNull();
    expect(document.activeElement).toBe(opener);

    PostService.showLikes(opener, '.feed-post', likes, 'Users like post');
    document.body.focus();
    pressEscape();
    expect(card.querySelector('.feed-popup')).toBeNull();
  });

  it('shows the placeholder for people without a photo', () => {
    const { card, opener } = mount();
    PostService.showLikes(opener, '.feed-post', [{ _id: 'u9', name: 'Bob', photo: '' }], 'Likes');
    expect(card.querySelector('.feed-popup_user_img img')?.getAttribute('src')).toBe(NO_PHOTO);
  });

  it('shows one list at a time, and the replaced one no longer reacts to Escape', () => {
    const first = mount();
    const second = mount();
    PostService.showLikes(first.opener, '.feed-post', likes, 'First');
    PostService.showLikes(second.opener, '.feed-post', likes, 'Second');

    const dialogs = document.querySelectorAll('[role="dialog"]');
    expect(dialogs).toHaveLength(1);
    expect(dialogs[0]?.textContent).toContain('Second');

    pressEscape();
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    // Only the open list handled Escape and gave focus back
    expect(document.activeElement).toBe(second.opener);
  });
});

describe('comments', () => {
  it('comment like and its counter are buttons with state', () => {
    const block = CommentService.addLikeBlock({ _id: 'c1', likes: ['u1'] }, 'u1');
    const like = button(block, '.comment-bottom_like_img');
    expect(nameOf(like)).toBe('Like comment');
    expect(like.getAttribute('aria-pressed')).toBe('true');
    expect(nameOf(button(block, '.comment-bottom_like_counter'))).toBe('Likes: 1');
  });

  it('edit and delete are named icon buttons', () => {
    const change = commentChangeView(comment, 'u1', '.comment', '.comment-edit');
    const [edit, remove] = change.querySelectorAll('button');
    expect(nameOf(edit)).toBe('Edit comment');
    expect(nameOf(remove)).toBe('Delete comment');
    expect(edit?.querySelector('img')?.getAttribute('alt')).toBe('');
  });

  it('editing moves focus into the form and back to Edit once saved', async () => {
    vi.spyOn(DataService, 'findCommentID').mockResolvedValue({ ...comment, author: 'u1' });
    const parent = document.createElement('div');
    parent.className = 'comment';
    parent.innerHTML = '<p class="comment-elem_text">Hi</p><div class="comment-edit"></div>';
    const edit = document.createElement('button');
    parent.append(edit);
    document.body.append(parent);

    await CommentService.editContentComment(
      edit,
      'c1',
      '.comment',
      '.comment-edit',
      '.comment-elem_text'
    );
    expect(document.activeElement?.tagName).toBe('TEXTAREA');

    parent
      .querySelector('form')
      ?.closest('.comment-edit-form')
      ?.dispatchEvent(new CustomEvent('comment-edited', { detail: 'Edited' }));
    expect(parent.querySelector('.comment-elem_text')?.textContent).toBe('Edited');
    expect(document.activeElement).toBe(edit);
  });

  it('a reply has a named delete button', async () => {
    const reply = await new CommentReplyView(comment, 'u1', 'Bob').render();
    expect(nameOf(button(reply, '.comment-reply_delete'))).toBe('Delete reply');
  });

  it('Reply opens the form with focus in it; closing gives focus back', () => {
    const parent = document.createElement('div');
    parent.className = 'comment';
    parent.append(
      commentBottom({ ...comment, author: { ...comment.author, _id: 'u2' } }, 'u1', '.comment')
    );
    document.body.append(parent);

    const reply = button(parent, '.comment-bottom_reply');
    reply.click();
    expect(document.activeElement?.tagName).toBe('TEXTAREA');

    const close = button(parent, '.comment-form_close');
    expect(nameOf(close)).toBe('Close reply');
    close.click();
    expect(parent.querySelector('#reply-block')).toBeNull();
    expect(document.activeElement).toBe(reply);
  });
});

describe('pagination', () => {
  it('is a nav of buttons that marks the current page and disables the edges', () => {
    const { wrapper } = getPageItemsForTest(1, 3);
    expect(wrapper.tagName).toBe('NAV');

    const prev = button(wrapper, '[aria-label="Previous page"]');
    expect(prev.disabled).toBe(true);
    expect(button(wrapper, '[aria-label="Next page"]').disabled).toBe(false);
    expect(nameOf(wrapper.querySelector('[aria-current="page"]'))).toBe('Page 1');
  });
});

describe('photo filters', () => {
  it('filters, save and reset are buttons; reset hands focus back to the filter', async () => {
    vi.spyOn(DataService, 'findPostID').mockResolvedValue({
      ...post,
      user: { _id: 'u1', name: 'Ann', photo: '' }
    });
    const page = await new FilterView(DataService, 'p1', imageFilters).render();
    document.body.append(page);

    const [first] = imageFilters;
    const choice = button(page, `.filter-choice_item[data-filter="${first}"]`);
    expect(nameOf(choice)).toBe(`Preview ${first} filter`);
    choice.click();

    const [save, reset] = page.querySelectorAll('.filter-show button');
    expect(save?.textContent).toBe('save');
    expect(reset).toBeInstanceOf(HTMLButtonElement);
    (reset as HTMLButtonElement).click();
    expect(document.activeElement).toBe(choice);
  });
});
