import { ApiError } from '../../services/dataService.ts';
import { ERRORSFORM } from '../variables.ts';

const TOAST_MS = 5000;
let timer: ReturnType<typeof setTimeout> | undefined;

/** A short message at the bottom of the screen, read out by screen readers. */
export function showToast(message: string): void {
  let toast = document.querySelector<HTMLElement>('#toast');
  if (!toast) {
    toast = document.createElement('div');
    toast.id = 'toast';
    toast.className = 'toast';
    toast.setAttribute('role', 'status');
    document.body.append(toast);
  }
  toast.textContent = message;
  toast.hidden = false;
  clearTimeout(timer);
  timer = setTimeout(() => {
    if (toast) toast.hidden = true;
  }, TOAST_MS);
}

/** What to tell the user when an action outside a form (like, report) was refused. */
export function actionErrorMessage(err: unknown): string {
  if (err instanceof ApiError) {
    if (err.status === 403 && err.message === 'Email not confirmed') {
      return ERRORSFORM.emailNotConfirmed;
    }
    if (err.status === 429) return ERRORSFORM.tooOften;
  }
  return 'Something went wrong, please try again.';
}

/** Logs the failure and tells the user. */
export function reportActionError(what: string, err: unknown): void {
  console.error(`${what} failed`, err);
  showToast(actionErrorMessage(err));
}
