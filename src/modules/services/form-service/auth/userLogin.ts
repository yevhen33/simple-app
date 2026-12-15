import { ERRORSFORM } from '../../../helper/variables.ts';
import { DataService, toCurrentUser } from '../../dataService.ts';
import { formText, showFormError } from '../formFields.ts';

export async function loginUser(form: HTMLFormElement): Promise<void> {
  const user = await DataService.findUser({
    login: formText(form, 'login'),
    password: formText(form, 'password')
  });

  if (!user) {
    showFormError(form, ERRORSFORM.notUser);
    return;
  }
  DataService.installCurrentUser(toCurrentUser(user));
  window.location.hash = '#/';
}
