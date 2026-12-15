import { DataService } from '../../../services/dataService.ts';
import { setPageLayout } from '../../../helper/utils/dom.ts';
import { elementCreate } from '../../../helper/utils/elementCreate.ts';
import { renderAll } from '../../../helper/utils/renderAll.ts';
import { commentFormView } from '../../templates/comment-templates/commentFormView.ts';
import { commentTitleView } from '../../templates/comment-templates/commentTitleView.ts';
import { CommentView } from '../../templates/comment-templates/commentView.ts';
import type { View } from './baseView.ts';

class CommentFeelView implements View {
  async render(postId: string): Promise<HTMLElement> {
    setPageLayout({ main: true });

    const wrapper = elementCreate({ elem: 'div', class: 'comment' });
    wrapper.append(await commentTitleView(postId, DataService));

    const all = await DataService.getCommentsPost(postId);
    const topLevel = all.filter(comment => !comment.commentID);
    const rendered = await renderAll(topLevel, comment =>
      new CommentView(
        comment,
        DataService,
        all.filter(reply => reply.commentID === comment._id)
      ).render()
    );

    const content = elementCreate({ elem: 'div', class: 'comment-content' });
    content.append(...rendered);
    wrapper.append(content, commentFormView(postId));
    return wrapper;
  }
}

export const commentsFeel = new CommentFeelView();
