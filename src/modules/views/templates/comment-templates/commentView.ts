import type { CommentWithAuthor } from '../../../../types.ts';
import type { DataServiceType } from '../../../services/dataService.ts';
import { elementCreate } from '../../../helper/utils/elementCreate.ts';
import { escapeHtml } from '../../../helper/utils/escapeHtml.ts';
import { profileLink } from '../../../helper/utils/profileLink.ts';
import { renderAll } from '../../../helper/utils/renderAll.ts';
import { NO_PHOTO } from '../../../helper/variables.ts';
import { commentBottom } from './commentBottom.ts';
import { commentChangeView } from './commentChange.ts';
import { CommentReplyView } from './commentReplyView.ts';

export class CommentView {
  private readonly comment: CommentWithAuthor;
  private readonly replies: CommentWithAuthor[];
  private readonly userID: string;

  constructor(comment: CommentWithAuthor, Data: DataServiceType, replies: CommentWithAuthor[]) {
    this.comment = comment;
    this.replies = replies;
    this.userID = Data.requireCurrent()._id;
  }

  private async repliesBlock(): Promise<HTMLElement> {
    const block = elementCreate({ elem: 'div', class: 'comment-elem_reply' });
    const rendered = await renderAll(this.replies, reply =>
      new CommentReplyView(reply, this.userID, this.comment.author.name).render()
    );
    block.append(...rendered);
    return block;
  }

  async render(): Promise<HTMLElement> {
    const { author, content } = this.comment;
    const wrapper = elementCreate({
      elem: 'div',
      class: 'comment-elem',
      content: `<div class="comment-elem_user">
          <div class="comment-elem_user_img"><img src="${escapeHtml(author.photo || NO_PHOTO)}" alt=""></div>
          <div class="comment-elem_user_name">${profileLink(author)}</div>
        </div>
        <div class="comment-elem_text">${escapeHtml(content)}</div>`,
      attName: 'data-comment',
      att: this.comment._id
    });

    wrapper.append(
      elementCreate({ elem: 'div', class: 'comment-edit' }),
      commentChangeView(this.comment, this.userID, '.comment-elem', '.comment-edit'),
      commentBottom(this.comment, this.userID, '.comment-elem'),
      await this.repliesBlock()
    );
    return wrapper;
  }
}
