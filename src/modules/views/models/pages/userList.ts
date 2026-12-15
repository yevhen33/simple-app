import { DataService } from '../../../services/dataService.ts';
import { setPageLayout } from '../../../helper/utils/dom.ts';
import { allUsersPage } from '../../templates/allUsersPage.ts';
import type { View } from './baseView.ts';
import { bindUserActions } from './userView.ts';

class UserList implements View {
  async render(): Promise<HTMLElement> {
    setPageLayout({ main: true, header: true });
    const current = DataService.requireCurrent();
    const users = await DataService.getUsersList();

    const list = document.createElement('div');
    list.innerHTML = '<h1>All Users Data</h1><br><br><br>';
    list.append(...users.filter(user => user._id !== current._id).map(allUsersPage));

    bindUserActions(list, '#all');
    return list;
  }
}

export const allPage = new UserList();
