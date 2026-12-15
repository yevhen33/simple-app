import { DataService } from '../../dataService.ts';
import { formFile, formRecordId, formText } from '../formFields.ts';

export async function editPost(form: HTMLFormElement): Promise<void> {
  const file = formFile(form, 'foto');

  await DataService.editPostData({
    _id: formRecordId(form),
    titlePost: formText(form, 'titlePost'),
    descriptionPost: formText(form, 'descriptionPost'),
    imageSrc: file ? await DataService.uploadUserImg(file) : undefined
  });
  window.location.hash = '#feed';
}
