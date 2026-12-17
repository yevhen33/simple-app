import type { CommentWithAuthor } from '../../../../types.ts';
import { elementCreate } from '../../../helper/utils/elementCreate.ts';
import { CommentService } from '../../../services/commentService.ts';
import { canRemove } from '../../../services/moderation/reportButton.ts';

export function commentChangeView(
  comment: CommentWithAuthor,
  userID: string,
  parentSelector: string,
  formSelector: string
): HTMLElement {
  const wrapper = elementCreate({ elem: 'div', class: 'comment-change' });
  const isAuthor = comment.author._id === userID;
  if (!canRemove(comment.author._id)) return wrapper;

  const edit = elementCreate({
    elem: 'div',
    class: 'comment-change_event',
    content: '<img src="./img/comment-edit.svg" alt="edit comment">'
  });
  const remove = elementCreate({
    elem: 'div',
    class: 'comment-change_event',
    content: '<img src="./img/comment-delete.svg" alt="delete comment">'
  });

  edit.addEventListener('click', () => {
    CommentService.editContentComment(
      edit,
      comment._id,
      parentSelector,
      formSelector,
      '.comment-elem_text'
    ).catch((err: unknown) => console.error('Opening the editor failed', err));
  });
  remove.addEventListener('click', async () => {
    try {
      await CommentService.deleteComment(comment);
      remove.closest(parentSelector)?.remove();
    } catch (err) {
      console.error('Deleting the comment failed', err);
    }
  });

  // A moderator removes someone else's comment but does not edit it
  if (isAuthor) wrapper.append(edit);
  wrapper.append(remove);
  return wrapper;
}
