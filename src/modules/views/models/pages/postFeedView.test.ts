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
