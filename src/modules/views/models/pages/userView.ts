import type { CurrentUser } from '../../../../types.ts';
import { DataService } from '../../../services/dataService.ts';
import { userDelete } from '../../../services/user-service/userDelete.ts';
import { setPageLayout } from '../../../helper/utils/dom.ts';
import { reportActionError } from '../../../helper/utils/toast.ts';
import { currentUserView } from '../../templates/currentPage.ts';
import { homePage } from '../../templates/homePage.ts';
import type { View } from './baseView.ts';

export const DELETE_ACCOUNT_QUESTION =
  'Delete your account? Your posts, comments and photos are deleted too. This cannot be undone.';

/** Handles the "Change" / "Delete" buttons rendered with data-event and data-user. */
export function bindUserActions(root: HTMLElement, redirectAfterDelete: string): void {
  root.addEventListener('click', e => {
    const button = e.target instanceof HTMLElement ? e.target.closest('button') : null;
    const userId = button?.dataset.user;
    if (!button || !userId) return;

    if (button.dataset.event === 'change') {
      window.location.hash = `#change:${userId}`;
    } else if (button.dataset.event === 'delete') {
      if (!window.confirm(DELETE_ACCOUNT_QUESTION)) return;
      button.disabled = true;
      userDelete(button, redirectAfterDelete).catch((err: unknown) => {
        button.disabled = false;
        reportActionError('Deleting the account', err);
      });
    }
  });
}

export class UserPage implements View {
  private readonly template: (user: CurrentUser) => HTMLElement;

  constructor(template: (user: CurrentUser) => HTMLElement) {
    this.template = template;
  }

  render(): HTMLElement {
    setPageLayout({ main: true });
    const element = this.template(DataService.requireCurrent());
    bindUserActions(element, '#login');
    return element;
  }
}

export const indexPage = new UserPage(homePage);

export const currentUserPage = new UserPage(currentUserView);
