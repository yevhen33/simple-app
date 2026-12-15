import { ERRORSFORM } from '../../../helper/variables.ts';
import { ApiError, DataService } from '../../dataService.ts';
import { formFile, formText, showFormError } from '../formFields.ts';

export async function createUser(form: HTMLFormElement): Promise<void> {
  const file = formFile(form, 'foto');
  try {
    await DataService.addNewUser({
      login: formText(form, 'login'),
      name: formText(form, 'name'),
      password: formText(form, 'password'),
      gender: formText(form, 'gender'),
      date: formText(form, 'date'),
      foto: file ? await DataService.uploadUserImg(file) : ''
    });
  } catch (err) {
    if (err instanceof ApiError && err.status === 409) {
      showFormError(form, ERRORSFORM.existUser);
      return;
    }
    throw err;
  }
  window.location.hash = '#login';
}
