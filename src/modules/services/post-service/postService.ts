import type { UserPreview } from '../../../types.ts';
import { elementCreate } from '../../helper/utils/elementCreate.ts';
import { escapeHtml } from '../../helper/utils/escapeHtml.ts';
import { DataService } from '../dataService.ts';

export const PostService = {
  /** The server also removes the post's comments and image. */
  postDelete: (id: string) => DataService.deletePost(id),

  postLike: async (element: HTMLElement, counter: HTMLElement): Promise<void> => {
    const id = element.dataset.post;
    if (!id) return;
    const user = DataService.requireCurrent()._id;
    const post = await DataService.findPostID(id);
    if (!post) return;
    const wasLiked = element.classList.contains('like');
    const likes = wasLiked
      ? post.likes.filter(item => item !== user)
      : [...post.likes.filter(item => item !== user), user];

    element.classList.toggle('like', !wasLiked);
    counter.textContent = String(likes.length);
    await DataService.updateLikes(id, likes);
  },

  showLikes: (
    element: HTMLElement,
    parentSelector: string,
    likes: UserPreview[],
    titlePopup: string
  ): void => {
    const parent = element.closest(parentSelector);
    if (likes.length === 0 || !parent) return;

    const wrapper = elementCreate({ elem: 'div', class: 'feed-popup' });
    const popup = elementCreate({ elem: 'div', class: 'feed-popup_content' });
    const close = elementCreate({ elem: 'div', class: 'feed-popup_close' });
    const title = elementCreate({ elem: 'h2', class: 'feed-popup_title', text: titlePopup });
    popup.append(close, title);
    wrapper.append(popup);

    for (const like of likes) {
      popup.append(
        elementCreate({
          elem: 'div',
          class: 'feed-popup_user',
          content: `<div class="feed-popup_user_img"><img src="${escapeHtml(like.foto)}" alt="${escapeHtml(like.name)}"></div>
            <div class="feed-popup_user_name">${escapeHtml(like.name)}</div>`
        })
      );
    }

    close.addEventListener('click', () => wrapper.remove());
    parent.append(wrapper);
  }
};
