import { DataService } from '../../dataService.ts';
import { formFile, formText } from '../formFields.ts';

export async function createPost(form: HTMLFormElement): Promise<void> {
  const file = formFile(form, 'foto');
  if (!file) throw new Error('A post needs an image');

  await DataService.addNewPost({
    user: DataService.requireCurrent()._id,
    titlePost: formText(form, 'titlePost'),
    descriptionPost: formText(form, 'descriptionPost'),
    imageSrc: await DataService.uploadUserImg(file)
  });
  window.location.hash = '#feed';
}
