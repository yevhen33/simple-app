import type { CommentWithAuthor } from '../../../../types.ts';
import { elementCreate } from '../../../helper/utils/elementCreate.ts';
import { BasicForm } from '../../models/forms/baseForm.ts';
import { formReplyComment } from '../form-content/formReplyComment.ts';

export function commentFormReplyView(comment: CommentWithAuthor): HTMLElement {
  return new BasicForm({
    parent: elementCreate({ elem: 'div', class: 'comment-form', id: 'reply-block' }),
    class: 'form-comment',
    id: 'reply',
    content: formReplyComment(comment.author.name),
    btn: 'Reply',
    user: comment._id
  }).render();
}
