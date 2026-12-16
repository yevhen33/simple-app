import { elementCreate } from './elementCreate.ts';

export interface Page {
  elements: HTMLElement[];
  /** False once the server returned a short page: there is nothing more to load. */
  hasMore: boolean;
}

/**
 * Fills `list` with the first page and returns a "Load more" button that appends
 * the following ones; the button hides itself after the last page.
 */
export async function loadMore(
  list: HTMLElement,
  fetchPage: (page: number) => Promise<Page>
): Promise<HTMLButtonElement> {
  const button = elementCreate({ elem: 'button', class: 'btn, btn-more', text: 'Load more' });
  button.type = 'button';
  let page = 1;

  const show = ({ elements, hasMore }: Page): void => {
    list.append(...elements);
    button.hidden = !hasMore;
  };

  show(await fetchPage(page));
  button.addEventListener('click', () => {
    button.disabled = true;
    fetchPage(page + 1)
      .then(next => {
        page += 1;
        show(next);
      })
      .catch((err: unknown) => console.error('Loading more failed', err))
      .finally(() => {
        button.disabled = false;
      });
  });
  return button;
}
