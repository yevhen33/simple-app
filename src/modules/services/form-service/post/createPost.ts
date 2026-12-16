import { DataService } from '../../dataService.ts';
import { formFile, formText } from '../formFields.ts';

export async function createPost(form: HTMLFormElement): Promise<void> {
  const file = formFile(form, 'photo');
  if (!file) throw new Error('A post needs an image');

  await DataService.addNewPost({
    title: formText(form, 'title'),
    description: formText(form, 'description'),
    imageSrc: await DataService.uploadUserImg(file)
  });
  window.location.hash = '#feed';
}
