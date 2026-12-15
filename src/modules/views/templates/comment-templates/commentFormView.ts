import { elementCreate } from '../../../helper/utils/elementCreate.ts';
import { BasicForm } from '../../models/forms/baseForm.ts';
import { formComment } from '../form-content/formComment.ts';

export function commentFormView(postId: string): HTMLElement {
  return new BasicForm({
    parent: elementCreate({ elem: 'div', class: 'comment-form' }),
    class: 'form-comment',
    id: 'comment',
    title: 'Add comment',
    content: formComment(),
    btn: 'Comment',
    user: postId
  }).render();
}
