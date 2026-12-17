import type { DataServiceType } from '../../services/dataService.ts';
import { elementCreate } from '../../helper/utils/elementCreate.ts';
import { clampPage, getPageItems } from '../../helper/utils/pagination.ts';

/** Page buttons; each click stores the chosen page, the feed then re-renders itself. */
export function paginationView(
  Data: DataServiceType,
  pagesCount: number,
  maxPages: number
): HTMLElement {
  const wrapper = elementCreate({ elem: 'nav', class: 'pagination-content' });
  wrapper.setAttribute('aria-label', 'Pages');
  const currentPage = clampPage(Data.getCurrentPagePosts() ?? 1, pagesCount);

  const pageButton = (text: string | number, page: number, active: boolean, label: string) => {
    const item = elementCreate({
      elem: 'button',
      class: `pagination-item, btn${active ? ', active' : ''}`,
      text
    });
    item.type = 'button';
    item.setAttribute('aria-label', label);
    item.addEventListener('click', () => Data.installCurrentPagePosts(clampPage(page, pagesCount)));
    return item;
  };
  // There is nothing before the first page or after the last one
  const stepButton = (text: string, page: number, edge: boolean, label: string) => {
    const item = pageButton(text, page, edge, label);
    item.disabled = edge;
    return item;
  };

  wrapper.append(stepButton('prev', currentPage - 1, currentPage === 1, 'Previous page'));
  for (const item of getPageItems(currentPage, pagesCount, maxPages)) {
    if (item === 'dots') {
      const dots = elementCreate({
        elem: 'span',
        class: 'pagination-item, btn, dots',
        text: '...'
      });
      dots.setAttribute('aria-hidden', 'true');
      wrapper.append(dots);
      continue;
    }
    const current = item === currentPage;
    const button = pageButton(item, item, current, `Page ${item}`);
    if (current) button.setAttribute('aria-current', 'page');
    wrapper.append(button);
  }
  wrapper.append(stepButton('next', currentPage + 1, currentPage === pagesCount, 'Next page'));

  return wrapper;
}
