import { CommentReplyView } from '../../../views/templates/comment-templates/commentReplyView.ts';
import { DataService } from '../../dataService.ts';
import { formRecordId, formText } from '../formFields.ts';

export async function replyComment(form: HTMLFormElement): Promise<void> {
  const commentId = formRecordId(form);
  const formWrapper = form.closest('.comment-form');
  const replyBlock = formWrapper?.closest('.comment-elem')?.querySelector('.comment-elem_reply');
  if (!formWrapper || !replyBlock) return;

  const authorName =
    formWrapper.querySelector('.comment-form_title')?.textContent?.split('@').pop() ?? '';
  const author = DataService.requireCurrent()._id;
  const parentComment = await DataService.findCommentID(commentId);
  if (!parentComment) throw new Error('The comment being answered no longer exists');

  const newComment = await DataService.addNewComment({
    content: formText(form, 'content'),
    author,
    post: parentComment.post,
    commentID: commentId
  });

  replyBlock.append(await new CommentReplyView(newComment, author, authorName).render());
  formWrapper.remove();
}
