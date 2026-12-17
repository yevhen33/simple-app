import type { CommentWithAuthor } from '../../../../types.ts';
import { elementCreate } from '../../../helper/utils/elementCreate.ts';
import { getTimeDiff } from '../../../helper/utils/getTimeDiff.ts';
import { CommentService } from '../../../services/commentService.ts';
import { reportButton } from '../../../services/moderation/reportButton.ts';
import { commentFormReplyView } from './commentFormReplyView.ts';

export function commentBottom(
  comment: CommentWithAuthor,
  userID: string,
  parentSelector: string
): HTMLElement {
  const wrapper = elementCreate({ elem: 'div', class: 'comment-bottom' });
  wrapper.append(
    elementCreate({
      elem: 'div',
      class: 'comment-bottom_date',
      text: getTimeDiff(comment.created)
    }),
    CommentService.addLikeBlock(comment, userID)
  );

  const reply = elementCreate({ elem: 'div', class: 'comment-bottom_reply', text: 'Reply' });
  reply.addEventListener('click', () => {
    // Only one reply form is open at a time
    document.querySelector('#reply-block')?.remove();

    const replyForm = commentFormReplyView(comment);
    const title = elementCreate({
      elem: 'div',
      class: 'comment-form_title',
      text: `You reply @${comment.author.name}`
    });
    const close = elementCreate({
      elem: 'div',
      class: 'comment-form_close',
      content: '<img src="./img/close.svg" alt="close">'
    });
    close.addEventListener('click', () => replyForm.remove());
    title.append(close);
    replyForm.append(title);

    reply.closest(parentSelector)?.append(replyForm);
  });
  wrapper.append(reply);
  if (comment.author._id !== userID) wrapper.append(reportButton('comment', comment._id));

  return wrapper;
}
