import type { CurrentUser } from '../../../../types.ts';
import { DataService } from '../../../services/dataService.ts';
import { userDelete } from '../../../services/user-service/userDelete.ts';
import { setPageLayout } from '../../../helper/utils/dom.ts';
import { currentUserView } from '../../templates/currentPage.ts';
import { homePage } from '../../templates/homePage.ts';
import type { View } from './baseView.ts';

/** Handles the "Change" / "Delete" buttons rendered with data-event and data-user. */
export function bindUserActions(root: HTMLElement, redirectAfterDelete: string): void {
  root.addEventListener('click', e => {
    const button = e.target instanceof HTMLElement ? e.target.closest('button') : null;
    const userId = button?.dataset.user;
    if (!button || !userId) return;

    if (button.dataset.event === 'change') {
      window.location.hash = `#change:${userId}`;
    } else if (button.dataset.event === 'delete') {
      userDelete(button, redirectAfterDelete).catch((err: unknown) =>
        console.error('Deleting the user failed', err)
      );
    }
  });
}

export class UserPage implements View {
  private readonly template: (user: CurrentUser) => HTMLElement;

  constructor(template: (user: CurrentUser) => HTMLElement) {
    this.template = template;
  }

  render(): HTMLElement {
    setPageLayout({ main: true, header: true });
    const element = this.template(DataService.requireCurrent());
    bindUserActions(element, '#login');
    return element;
  }
}

export const indexPage = new UserPage(homePage);

export const currentUserPage = new UserPage(currentUserView);
