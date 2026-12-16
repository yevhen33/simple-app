import { describe, expect, it, vi } from 'vitest';
import { loadMore, type Page } from './loadMore.ts';

const item = (text: string): HTMLElement => {
  const el = document.createElement('div');
  el.textContent = text;
  return el;
};

describe('loadMore', () => {
  it('shows the first page, appends the next ones and hides after the last', async () => {
    const pages: Record<number, Page> = {
      1: { elements: [item('a'), item('b')], hasMore: true },
      2: { elements: [item('c')], hasMore: false }
    };
    const fetchPage = vi.fn((page: number) =>
      Promise.resolve(pages[page] ?? { elements: [], hasMore: false })
    );
    const list = document.createElement('div');

    const button = await loadMore(list, fetchPage);
    expect(list.textContent).toBe('ab');
    expect(button.hidden).toBe(false);

    button.click();
    await vi.waitFor(() => expect(list.textContent).toBe('abc'));
    expect(fetchPage).toHaveBeenLastCalledWith(2);
    expect(button.hidden).toBe(true);
  });

  it('keeps the button usable when a page fails to load', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const fetchPage = vi
      .fn<(page: number) => Promise<Page>>()
      .mockResolvedValueOnce({ elements: [item('a')], hasMore: true })
      .mockRejectedValueOnce(new Error('offline'));
    const button = await loadMore(document.createElement('div'), fetchPage);

    button.click();
    await vi.waitFor(() => expect(consoleError).toHaveBeenCalled());
    expect(button.disabled).toBe(false);
    expect(button.hidden).toBe(false);
  });
});
