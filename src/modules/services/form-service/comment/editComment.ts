import { DataService } from '../../dataService.ts';
import { formRecordId, formText } from '../formFields.ts';

export async function editComment(form: HTMLFormElement): Promise<void> {
  const content = formText(form, 'content');
  await DataService.editComment(formRecordId(form), content);
  // Lets the comment view swap in the new text once the server accepted it
  form.dispatchEvent(new CustomEvent('comment-edited', { detail: content, bubbles: true }));
}
