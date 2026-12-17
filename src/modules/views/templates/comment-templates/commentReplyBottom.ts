import type { CommentWithAuthor } from '../../../../types.ts';
import { elementCreate } from '../../../helper/utils/elementCreate.ts';
import { getTimeDiff } from '../../../helper/utils/getTimeDiff.ts';
import { CommentService } from '../../../services/commentService.ts';
import { reportButton } from '../../../services/moderation/reportButton.ts';

export function commentReplyBottom(comment: CommentWithAuthor, userID: string): HTMLElement {
  const wrapper = elementCreate({ elem: 'div', class: 'comment-bottom, reply' });
  wrapper.append(
    elementCreate({
      elem: 'div',
      class: 'comment-bottom_date',
      text: getTimeDiff(comment.created)
    }),
    CommentService.addLikeBlock(comment, userID)
  );
  if (comment.author._id !== userID) wrapper.append(reportButton('comment', comment._id));
  return wrapper;
}
