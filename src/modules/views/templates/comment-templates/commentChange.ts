import type { CommentWithAuthor } from '../../../../types.ts';
import { elementCreate, iconButton } from '../../../helper/utils/elementCreate.ts';
import { reportActionError } from '../../../helper/utils/toast.ts';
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

  const edit = iconButton('comment-change_event', 'Edit comment', './img/comment-edit.svg');
  const remove = iconButton('comment-change_event', 'Delete comment', './img/comment-delete.svg');

  edit.addEventListener('click', () => {
    CommentService.editContentComment(
      edit,
      comment._id,
      parentSelector,
      formSelector,
      '.comment-elem_text'
    ).catch((err: unknown) => reportActionError('Opening the editor', err));
  });
  remove.addEventListener('click', async () => {
    try {
      await CommentService.deleteComment(comment);
      remove.closest(parentSelector)?.remove();
    } catch (err) {
      reportActionError('Deleting the comment', err);
    }
  });

  // A moderator removes someone else's comment but does not edit it
  if (isAuthor) wrapper.append(edit);
  wrapper.append(remove);
  return wrapper;
}
