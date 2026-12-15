import type { Comment } from '../../../../types.ts';
import { elementCreate } from '../../../helper/utils/elementCreate.ts';
import { BasicForm } from '../../models/forms/baseForm.ts';
import { formEditComment } from '../form-content/formEditComment.ts';

export function commentFormEditView(comment: Pick<Comment, '_id' | 'content'>): HTMLElement {
  return new BasicForm({
    parent: elementCreate({ elem: 'div', class: 'comment-edit-form' }),
    class: 'form-comment-edit',
    id: 'comment-edit',
    content: formEditComment(comment.content),
    btn: 'Edit',
    user: comment._id
  }).render();
}
