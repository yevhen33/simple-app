import type { DataServiceType } from '../../services/dataService.ts';
import { elementCreate } from '../../helper/utils/elementCreate.ts';
import { clampPage, getPageItems } from '../../helper/utils/pagination.ts';

/** Page buttons; each click stores the chosen page, the feed then re-renders itself. */
export function paginationView(
  Data: DataServiceType,
  pagesCount: number,
  maxPages: number
): HTMLElement {
  const wrapper = elementCreate({ elem: 'div', class: 'pagination-content' });
  const currentPage = clampPage(Data.getCurrentPagePosts() ?? 1, pagesCount);

  const pageButton = (text: string | number, page: number, active: boolean) => {
    const item = elementCreate({
      elem: 'div',
      class: `pagination-item, btn${active ? ', active' : ''}`,
      text
    });
    item.addEventListener('click', () => Data.installCurrentPagePosts(clampPage(page, pagesCount)));
    return item;
  };

  wrapper.append(pageButton('prev', currentPage - 1, currentPage === 1));
  for (const item of getPageItems(currentPage, pagesCount, maxPages)) {
    wrapper.append(
      item === 'dots'
        ? elementCreate({ elem: 'div', class: 'pagination-item, btn, dots', text: '...' })
        : pageButton(item, item, item === currentPage)
    );
  }
  wrapper.append(pageButton('next', currentPage + 1, currentPage === pagesCount));

  return wrapper;
}
