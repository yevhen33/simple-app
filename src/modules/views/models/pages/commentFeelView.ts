import { DataService } from '../../../services/dataService.ts';
import { setPageLayout } from '../../../helper/utils/dom.ts';
import { elementCreate } from '../../../helper/utils/elementCreate.ts';
import { loadMore } from '../../../helper/utils/loadMore.ts';
import { renderAll } from '../../../helper/utils/renderAll.ts';
import { LIST_PAGE_SIZE } from '../../../services/dataService.ts';
import { commentFormView } from '../../templates/comment-templates/commentFormView.ts';
import { commentTitleView } from '../../templates/comment-templates/commentTitleView.ts';
import { CommentView } from '../../templates/comment-templates/commentView.ts';
import type { View } from './baseView.ts';

class CommentFeelView implements View {
  async render(postId: string): Promise<HTMLElement> {
    setPageLayout({ main: true });

    const wrapper = elementCreate({ elem: 'div', class: 'comment' });
    wrapper.append(await commentTitleView(postId, DataService));

    const content = elementCreate({ elem: 'div', class: 'comment-content' });
    const more = await loadMore(content, async page => {
      const all = await DataService.getCommentsPost(postId, page);
      const topLevel = all.filter(comment => !comment.commentID);
      // A comment posted on this page is already shown; a later page would bring it again
      const shown = new Set(
        [...content.querySelectorAll<HTMLElement>('[data-comment]')].map(el => el.dataset.comment)
      );
      const fresh = topLevel.filter(comment => !shown.has(comment._id));
      const elements = await renderAll(fresh, comment =>
        new CommentView(
          comment,
          DataService,
          all.filter(reply => reply.commentID === comment._id)
        ).render()
      );
      return { elements, hasMore: topLevel.length === LIST_PAGE_SIZE };
    });
    wrapper.append(content, more, commentFormView(postId));
    return wrapper;
  }
}

export const commentsFeel = new CommentFeelView();
