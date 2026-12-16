import { DataService } from '../../../services/dataService.ts';
import { setPageLayout } from '../../../helper/utils/dom.ts';
import { loadMore } from '../../../helper/utils/loadMore.ts';
import { LIST_PAGE_SIZE } from '../../../services/dataService.ts';
import { allUsersPage } from '../../templates/allUsersPage.ts';
import type { View } from './baseView.ts';

class UserList implements View {
  async render(): Promise<HTMLElement> {
    setPageLayout({ main: true, header: true });
    DataService.requireCurrent();
    const wrapper = document.createElement('div');
    wrapper.innerHTML = '<h1>All Users Data</h1><br><br><br>';
    const list = document.createElement('div');
    // The server leaves the signed-in user out of the list
    const more = await loadMore(list, async page => {
      const users = await DataService.getUsersList(page);
      return { elements: users.map(allUsersPage), hasMore: users.length === LIST_PAGE_SIZE };
    });
    wrapper.append(list, more);
    return wrapper;
  }
}

export const allPage = new UserList();
