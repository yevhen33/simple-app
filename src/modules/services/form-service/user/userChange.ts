import type { User } from '../../../../types.ts';
import { ERRORSFORM } from '../../../helper/variables.ts';
import { ApiError, DataService, toCurrentUser } from '../../dataService.ts';
import { formFile, formRecordId, formText, showFormError } from '../formFields.ts';

export async function changeUser(form: HTMLFormElement): Promise<void> {
  const userId = formRecordId(form);
  const file = formFile(form, 'photo');
  const password = formText(form, 'password');

  let user: User;
  try {
    user = await DataService.upDataUser(userId, {
      name: formText(form, 'name'),
      // An empty password field keeps the current password
      password: password || undefined,
      currentPassword: password ? formText(form, 'currentPassword') : undefined,
      photo: file ? await DataService.uploadUserImg(file) : undefined
    });
  } catch (err) {
    if (err instanceof ApiError && err.status === 403) {
      showFormError(form, ERRORSFORM.wrongPassword);
      return;
    }
    throw err;
  }

  // The server only lets people change their own profile
  // The PATCH answer does not repeat the moderator flag; a profile edit doesn't change it
  const isModerator = DataService.getCurrent()?.isModerator === true;
  DataService.installCurrentUser({ ...toCurrentUser(user), isModerator });
  window.location.hash = '#current';
}
