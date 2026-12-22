import type { UserPreview } from '../../../types.ts';
import { elementCreate } from '../../helper/utils/elementCreate.ts';
import { escapeHtml } from '../../helper/utils/escapeHtml.ts';
import { NO_PHOTO } from '../../helper/variables.ts';
import { DataService } from '../dataService.ts';

/** Shows the like state on a like toggle, for the eye and for screen readers. */
export function setLiked(element: HTMLElement, liked: boolean): void {
  element.classList.toggle('like', liked);
  element.setAttribute('aria-pressed', String(liked));
}

export const PostService = {
  /** The server also removes the post's comments and image. */
  postDelete: (id: string) => DataService.deletePost(id),

  postLike: async (element: HTMLElement, counter: HTMLElement): Promise<void> => {
    const id = element.dataset.post;
    if (!id) return;
    const wasLiked = element.classList.contains('like');
    setLiked(element, !wasLiked);
    try {
      // The server knows who is liking; its answer also brings other people's likes up to date
      const post = await DataService.updateLikes(id, !wasLiked);
      counter.textContent = String(post.likes.length);
    } catch (err) {
      // Refused (unconfirmed email, too many likes): show the like as it really is
      setLiked(element, wasLiked);
      throw err;
    }
  },

  showLikes: (
    element: HTMLElement,
    parentSelector: string,
    likes: UserPreview[],
    titlePopup: string
  ): void => {
    const parent = element.closest(parentSelector);
    if (likes.length === 0 || !parent) return;

    // Only one list is open at a time
    document.querySelector('.feed-popup')?.remove();

    const titleId = `likes-title-${Date.now()}`;
    const wrapper = elementCreate({ elem: 'div', class: 'feed-popup' });
    const popup = elementCreate({ elem: 'div', class: 'feed-popup_content' });
    popup.setAttribute('role', 'dialog');
    popup.setAttribute('aria-labelledby', titleId);
    const close = elementCreate({ elem: 'button', class: 'feed-popup_close' });
    close.type = 'button';
    close.setAttribute('aria-label', 'Close');
    const title = elementCreate({
      elem: 'h2',
      class: 'feed-popup_title',
      id: titleId,
      text: titlePopup
    });
    popup.append(close, title);
    wrapper.append(popup);

    for (const like of likes) {
      popup.append(
        elementCreate({
          elem: 'div',
          class: 'feed-popup_user',
          content: `<div class="feed-popup_user_img"><img src="${escapeHtml(like.photo || NO_PHOTO)}" alt=""></div>
            <div class="feed-popup_user_name">${escapeHtml(like.name)}</div>`
        })
      );
    }

    // On the document: a click inside the list can leave focus outside it.
    // A list replaced by another one or left behind by navigation just unhooks itself.
    const onKeydown = (e: KeyboardEvent) => {
      if (!wrapper.isConnected) document.removeEventListener('keydown', onKeydown);
      else if (e.key === 'Escape') closePopup();
    };
    const closePopup = () => {
      document.removeEventListener('keydown', onKeydown);
      wrapper.remove();
      // Keyboard users land back on the control that opened the list
      element.focus();
    };
    close.addEventListener('click', closePopup);
    document.addEventListener('keydown', onKeydown);
    parent.append(wrapper);
    close.focus();
  }
};
