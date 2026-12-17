import type { ReportTarget } from '../../../types.ts';
import { elementCreate } from '../../helper/utils/elementCreate.ts';
import { reportActionError } from '../../helper/utils/toast.ts';
import { ApiError, DataService } from '../dataService.ts';

/** Asks why, sends the report and says on the button how it went. */
export function reportButton(target: ReportTarget, targetId: string): HTMLButtonElement {
  const button = elementCreate({ elem: 'button', class: 'report-btn', text: 'Report' });
  button.type = 'button';

  button.addEventListener('click', () => {
    const reason = window.prompt(`Why are you reporting this ${target}?`)?.trim();
    if (!reason) return;
    button.disabled = true;
    DataService.report(target, targetId, reason)
      .then(() => {
        button.textContent = 'Reported';
      })
      .catch((err: unknown) => {
        if (err instanceof ApiError && err.status === 409) {
          button.textContent = 'Already reported';
          return;
        }
        reportActionError('Reporting', err);
        button.textContent = 'Report failed, try again';
        button.disabled = false;
      });
  });
  return button;
}

/** Whether the signed-in user may remove content that `authorId` wrote. */
export function canRemove(authorId: string): boolean {
  const user = DataService.getCurrent();
  return Boolean(user && (user._id === authorId || user.isModerator));
}
