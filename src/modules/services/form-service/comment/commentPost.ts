import { qs } from '../../../helper/utils/dom.ts';
import { CommentView } from '../../../views/templates/comment-templates/commentView.ts';
import { DataService } from '../../dataService.ts';
import { formRecordId, formText } from '../formFields.ts';

export async function commentPost(form: HTMLFormElement): Promise<void> {
  const newComment = await DataService.addNewComment(formRecordId(form), {
    content: formText(form, 'content')
  });

  const element = await new CommentView(newComment, DataService, []).render();
  qs(document, '.comment-content').append(element);
  form.reset();
}
