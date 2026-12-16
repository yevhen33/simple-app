import { DataService } from '../../dataService.ts';
import { formFile, formRecordId, formText } from '../formFields.ts';

export async function editPost(form: HTMLFormElement): Promise<void> {
  const file = formFile(form, 'photo');

  await DataService.editPostData(formRecordId(form), {
    title: formText(form, 'title'),
    description: formText(form, 'description'),
    imageSrc: file ? await DataService.uploadUserImg(file) : undefined
  });
  window.location.hash = '#feed';
}
