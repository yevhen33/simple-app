import { DataService } from '../../services/dataService.ts';
import { paginationView } from './paginationView.ts';

/** Renders the pagination for a given page and exposes the page a click stored. */
export function getPageItemsForTest(current: number, pagesCount: number) {
  DataService.installCurrentPagePosts(current);
  const wrapper = paginationView(DataService, pagesCount, 5);
  return { wrapper, stored: () => DataService.getCurrentPagePosts() };
}
