import type { FeedPost } from '../../../../types.ts';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/** A fresh feed: the view keeps its page-size choice in module state. */
async function renderFeed(total: number) {
  vi.resetModules();
  const { DataService } = await import('../../../services/dataService.ts');
  const { FiltersPost } = await import('../../../services/post-service/filterPosts.ts');
  DataService.installCurrentUser({ _id: 'u1', login: 'a@b.c', name: 'Ann', photo: '' });
  vi.spyOn(FiltersPost, 'counterPosts').mockResolvedValue(total);
  const filterData = vi.spyOn(FiltersPost, 'filterData').mockResolvedValue([]);

  const { postFeed } = await import('./postFeedView.ts');
  const root = document.createElement('div');
  root.id = 'root';
  document.body.append(root);
  root.append(postFeed.render());
  // The posts and the page buttons arrive after the first render
  await vi.waitFor(() => expect(root.querySelector('.pagination nav')).not.toBeNull());
  return { root, filterData };
}

const pressed = (root: HTMLElement) =>
  [...root.querySelectorAll('.btn-limit[aria-pressed="true"]')].map(b => b.textContent);

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  vi.restoreAllMocks();
  document.body.replaceChildren();
});

describe('feed page size', () => {
  it('keeps focus on the chosen size after the buttons are redrawn', async () => {
    const { root } = await renderFeed(3);
    expect(pressed(root)).toEqual(['1']);

    const three = [...root.querySelectorAll<HTMLButtonElement>('.btn-limit')].find(
      b => b.textContent === '3'
    );
    three?.focus();
    three?.click();

    expect(pressed(root)).toEqual(['3']);
    expect(document.activeElement?.textContent).toBe('3');
    expect(document.activeElement?.getAttribute('aria-pressed')).toBe('true');
  });

  it('does nothing when the current size is chosen again', async () => {
    const { root, filterData } = await renderFeed(3);
    const calls = filterData.mock.calls.length;
    root.querySelector<HTMLButtonElement>('.btn-limit[aria-pressed="true"]')?.click();
    await Promise.resolve();
    expect(filterData.mock.calls.length).toBe(calls);
  });
});

describe('feed pagination', () => {
  it('moves focus to the new current page after a page button is used', async () => {
    const { root } = await renderFeed(3);
    root.querySelector<HTMLButtonElement>('[aria-label="Next page"]')?.click();

    await vi.waitFor(() =>
      expect(document.activeElement?.getAttribute('aria-label')).toBe('Page 2')
    );
    expect(document.activeElement?.getAttribute('aria-current')).toBe('page');
  });

  it('leaves focus alone when the feed is reloaded by a sort button', async () => {
    const { root, filterData } = await renderFeed(3);
    const sort = root.querySelector<HTMLButtonElement>('.btn-filter');
    sort?.focus();
    const calls = filterData.mock.calls.length;
    sort?.click();

    await vi.waitFor(() => expect(filterData.mock.calls.length).toBeGreaterThan(calls));
    await vi.waitFor(() => expect(root.querySelector('.pagination nav')).not.toBeNull());
    expect(document.activeElement).toBe(sort);
  });
});

describe('feed contents', () => {
  const post = (id: string): FeedPost => ({
    _id: id,
    title: id,
    description: '',
    imageSrc: 'x.png',
    created: '2026-01-01T00:00:00Z',
    user: { _id: 'u1', name: 'Ann' },
    likes: []
  });

  /** One post per page, served from `posts`, which a delete shrinks. */
  async function feedOf(posts: string[], { page = 1, filter }: { page?: number; filter?: string }) {
    vi.resetModules();
    localStorage.setItem('currentPagePosts', String(page));
    if (filter) localStorage.setItem('filterPosts', JSON.stringify(filter));
    const { DataService } = await import('../../../services/dataService.ts');
    const { FiltersPost } = await import('../../../services/post-service/filterPosts.ts');
    DataService.installCurrentUser({ _id: 'u1', login: 'a@b.c', name: 'Ann', photo: '' });
    vi.spyOn(DataService, 'countCommentsPost').mockResolvedValue(0);
    vi.spyOn(DataService, 'deletePost').mockImplementation(async id => {
      posts.splice(posts.indexOf(id), 1);
      return null;
    });
    vi.spyOn(FiltersPost, 'counterPosts').mockImplementation(async () => posts.length);
    const filterData = vi
      .spyOn(FiltersPost, 'filterData')
      .mockImplementation(async (_filter, n) => posts.slice(n - 1, n).map(post));
    const { postFeed } = await import('./postFeedView.ts');
    const root = document.createElement('div');
    root.id = 'root';
    document.body.append(root);
    return { root, filterData, DataService, open: () => root.replaceChildren(postFeed.render()) };
  }
  const titles = (root: HTMLElement) =>
    [...root.querySelectorAll('.feed-post_title')].map(title => title.textContent);

  it('shows the last page when the stored one no longer exists', async () => {
    const { root, open, DataService } = await feedOf(['a', 'b'], { page: 5 });
    open();
    await vi.waitFor(() => expect(titles(root)).toEqual(['b']));
    expect(root.querySelector('[aria-current="page"]')?.textContent).toBe('2');
    expect(DataService.getCurrentPagePosts()).toBe(2);
  });

  it('moves to the previous page after the last post of a page is deleted', async () => {
    const { root, open } = await feedOf(['a', 'b'], { page: 2 });
    open();
    await vi.waitFor(() => expect(titles(root)).toEqual(['b']));

    root.querySelector<HTMLButtonElement>('.feed-post_delete')?.click();

    await vi.waitFor(() => expect(titles(root)).toEqual(['a']));
    // One post is left: nothing to page through
    expect(root.querySelector('.pagination nav')).toBeNull();
  });

  it('shows an empty feed when there are no posts', async () => {
    const { root, open, filterData } = await feedOf([], {});
    open();
    await vi.waitFor(() => expect(filterData).toHaveBeenCalled());
    expect(titles(root)).toEqual([]);
  });

  it('ignores an answer that arrives after a newer one', async () => {
    const { root, open, filterData } = await feedOf(['a'], {});
    let answerFirst: (posts: FeedPost[]) => void = () => undefined;
    filterData
      .mockReturnValueOnce(new Promise(resolve => (answerFirst = resolve)))
      .mockResolvedValueOnce([post('newer')]);
    open();
    root.querySelector<HTMLButtonElement>('.btn-filter')?.click();
    await vi.waitFor(() => expect(titles(root)).toEqual(['newer']));

    answerFirst([post('stale')]);
    await new Promise(resolve => setTimeout(resolve, 10));
    expect(titles(root)).toEqual(['newer']);
  });

  it.each([
    ['myPosts', 'Only my posts'],
    ['oldPosts', 'Feed all posts'],
    [undefined, 'New posts above']
  ])('with the stored filter %s the title is "%s"', async (filter, title) => {
    const { root, open } = await feedOf(['a'], { filter });
    open();
    expect(root.querySelector('.feed-title')?.textContent).toBe(title);
    await vi.waitFor(() => expect(titles(root)).toEqual(['a']));
  });
});
