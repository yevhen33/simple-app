import { DataService, toCurrentUser } from '../../dataService.ts';
import { formFile, formRecordId, formText } from '../formFields.ts';

export async function changeUser(form: HTMLFormElement): Promise<void> {
  const userId = formRecordId(form);
  const file = formFile(form, 'foto');
  const password = formText(form, 'password');

  const user = await DataService.upDataUser({
    _id: userId,
    name: formText(form, 'name'),
    // An empty password field keeps the current password
    password: password || undefined,
    foto: file ? await DataService.uploadUserImg(file) : undefined
  });

  if (userId === DataService.getCurrent()?._id) {
    DataService.installCurrentUser(toCurrentUser(user));
    window.location.hash = '#current';
  } else {
    window.location.hash = '#all';
  }
}
