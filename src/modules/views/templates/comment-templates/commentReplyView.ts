import type { CommentWithAuthor } from '../../../../types.ts';
import { elementCreate } from '../../../helper/utils/elementCreate.ts';
import { escapeHtml } from '../../../helper/utils/escapeHtml.ts';
import { profileLink } from '../../../helper/utils/profileLink.ts';
import { NO_PHOTO } from '../../../helper/variables.ts';
import { CommentService } from '../../../services/commentService.ts';
import { canRemove } from '../../../services/moderation/reportButton.ts';
import { commentReplyBottom } from './commentReplyBottom.ts';

export class CommentReplyView {
  private readonly comment: CommentWithAuthor;
  private readonly userID: string;
  /** Name of the author being answered, shown as "@name". */
  private readonly replyTo: string;

  constructor(comment: CommentWithAuthor, userID: string, replyTo: string) {
    this.comment = comment;
    this.userID = userID;
    this.replyTo = replyTo;
  }

  private deleteButton(parent: HTMLElement): HTMLElement {
    const button = elementCreate({
      elem: 'div',
      class: 'comment-reply_delete',
      content: '<img src="./img/comment-delete.svg" alt="delete comment">'
    });
    button.addEventListener('click', async () => {
      try {
        await CommentService.deleteComment(this.comment);
        parent.remove();
      } catch (err) {
        console.error('Deleting the reply failed', err);
      }
    });
    return button;
  }

  async render(): Promise<HTMLElement> {
    const { author, content } = this.comment;
    const wrapper = elementCreate({
      elem: 'div',
      class: 'comment-reply',
      content: `<div class="comment-reply_content"><div class="comment-reply_user">
          <div class="comment-reply_user_img"><img src="${escapeHtml(author.photo || NO_PHOTO)}" alt=""></div>
          <div class="comment-reply_user_name">${profileLink(author)}</div>
        </div>
        <div class="comment-reply_text"><span>@${escapeHtml(this.replyTo)}</span> ${escapeHtml(content)}</div></div>`
    });

    if (canRemove(author._id)) wrapper.append(this.deleteButton(wrapper));
    wrapper.append(commentReplyBottom(this.comment, this.userID));
    return wrapper;
  }
}
