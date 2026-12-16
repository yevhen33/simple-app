import type { User } from '../../../../types.ts';
import { ERRORSFORM } from '../../../helper/variables.ts';
import { ApiError, DataService, toCurrentUser } from '../../dataService.ts';
import { formFile, formRecordId, formText, showFormError } from '../formFields.ts';

export async function changeUser(form: HTMLFormElement): Promise<void> {
  const userId = formRecordId(form);
  const file = formFile(form, 'foto');
  const password = formText(form, 'password');

  let user: User;
  try {
    user = await DataService.upDataUser({
      _id: userId,
      name: formText(form, 'name'),
      // An empty password field keeps the current password
      password: password || undefined,
      currentPassword: password ? formText(form, 'currentPassword') : undefined,
      foto: file ? await DataService.uploadUserImg(file) : undefined
    });
  } catch (err) {
    if (err instanceof ApiError && err.status === 403) {
      showFormError(form, ERRORSFORM.wrongPassword);
      return;
    }
    throw err;
  }

  // The server only lets people change their own profile
  DataService.installCurrentUser(toCurrentUser(user));
  window.location.hash = '#current';
}
