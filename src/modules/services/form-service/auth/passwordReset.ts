import { ERRORSFORM } from '../../../helper/variables.ts';
import { ApiError, DataService } from '../../dataService.ts';
import { formText, showFormError, showFormNotice } from '../formFields.ts';

/** The token of a "#reset:<token>" link. */
export function resetTokenFromHash(hash: string): string {
  const separator = hash.indexOf(':');
  return separator === -1 ? '' : hash.slice(separator + 1);
}

export async function requestPasswordReset(form: HTMLFormElement): Promise<void> {
  await DataService.requestPasswordReset(formText(form, 'login'));
  form.reset();
  showFormNotice(
    form,
    'If an account exists for this address, we sent it a link. Check your inbox.'
  );
}

export async function resetPassword(form: HTMLFormElement): Promise<void> {
  try {
    await DataService.resetPassword(
      resetTokenFromHash(window.location.hash),
      formText(form, 'password')
    );
  } catch (err) {
    if (err instanceof ApiError && err.status === 400) {
      showFormError(form, ERRORSFORM.resetLink);
      return;
    }
    throw err;
  }
  form.reset();
  form.querySelector('button.btn')?.remove();
  showFormNotice(form, 'Your password is changed. Sign in with the new one.');
}
